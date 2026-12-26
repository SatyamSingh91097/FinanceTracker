using FinanceTracker.Application;
using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Features.Auth;
using FinanceTracker.Infrastructure.Identity;
using FinanceTracker.UnitTests.Common;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;

namespace FinanceTracker.UnitTests.Auth;

public sealed class AuthServiceTests
{
    private readonly FakeClock _clock = new();
    private readonly FakeCurrentUser _user = new();
    private readonly Infrastructure.Persistence.AppDbContext _db;
    private readonly Mock<IEmailSender> _email = new();
    private readonly AuthService _sut;

    public AuthServiceTests()
    {
        _db = TestDb.Create(_user, _clock);
        var tokens = new TokenService(Options.Create(new JwtOptions { Secret = new string('k', 48) }), _clock);
        _sut = new AuthService(_db, tokens, new PasswordHasherService(), _email.Object, _user, _clock,
            Options.Create(new AppOptions()), NullLogger<AuthService>.Instance);
    }

    [Fact]
    public async Task Register_creates_user_with_default_categories_and_returns_tokens()
    {
        var result = await _sut.RegisterAsync(new RegisterRequest("Jane Doe", "jane@example.com", "Passw0rd!"), default);

        result.AccessToken.Should().NotBeNullOrEmpty();
        result.RefreshToken.Should().NotBeNullOrEmpty();
        result.User.Role.Should().Be("User");
        (await _db.Categories.CountAsync(c => c.UserId == result.User.Id)).Should().BeGreaterThan(10);
    }

    [Fact]
    public async Task Register_with_duplicate_email_is_rejected_case_insensitively()
    {
        await _sut.RegisterAsync(new RegisterRequest("A", "dup@example.com", "Passw0rd!"), default);
        var act = () => _sut.RegisterAsync(new RegisterRequest("B", "DUP@example.com", "Passw0rd!"), default);
        await act.Should().ThrowAsync<ConflictException>();
    }

    [Fact]
    public async Task Login_with_wrong_password_locks_account_after_five_attempts()
    {
        await _sut.RegisterAsync(new RegisterRequest("A", "lock@example.com", "Passw0rd!"), default);
        for (var i = 0; i < 5; i++)
            await FluentActions.Awaiting(() => _sut.LoginAsync(new LoginRequest("lock@example.com", "wrong"), default))
                .Should().ThrowAsync<UnauthorizedException>();

        var act = () => _sut.LoginAsync(new LoginRequest("lock@example.com", "Passw0rd!"), default);
        (await act.Should().ThrowAsync<UnauthorizedException>()).WithMessage("*locked*");
    }

    [Fact]
    public async Task Refresh_rotates_token_and_reuse_revokes_whole_family()
    {
        var first = await _sut.RegisterAsync(new RegisterRequest("A", "rot@example.com", "Passw0rd!"), default);
        var second = await _sut.RefreshAsync(first.RefreshToken, default);
        second.RefreshToken.Should().NotBe(first.RefreshToken);

        // Replaying the already-rotated token is treated as theft...
        await FluentActions.Awaiting(() => _sut.RefreshAsync(first.RefreshToken, default)).Should().ThrowAsync<UnauthorizedException>();
        // ...which also invalidates the legitimately issued newer token.
        await FluentActions.Awaiting(() => _sut.RefreshAsync(second.RefreshToken, default)).Should().ThrowAsync<UnauthorizedException>();
    }

    [Fact]
    public async Task ForgotPassword_for_unknown_email_sends_nothing()
    {
        await _sut.ForgotPasswordAsync("nobody@example.com", default);
        _email.Verify(e => e.SendAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }
}
