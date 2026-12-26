import { Directive, ElementRef, HostListener, inject, input, NgZone, OnDestroy } from '@angular/core';

/**
 * Smooth 60fps GPU-composited 3D perspective tilt + specular light sheen on hover.
 * Runs pointer tracking outside Angular change detection and disables itself on touch / reduced-motion.
 */
@Directive({
  selector: '[ftTilt3d]',
  standalone: true,
  host: { class: 'ft-3d-card' },
})
export class Tilt3dDirective implements OnDestroy {
  private readonly el = inject(ElementRef<HTMLElement>);
  private readonly zone = inject(NgZone);
  readonly maxTilt = input(6);
  readonly liftScale = input(1.012);

  private rafId = 0;
  private readonly canHover =
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  @HostListener('pointermove', ['$event'])
  onMove(e: PointerEvent): void {
    if (!this.canHover) return;
    this.zone.runOutsideAngular(() => {
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.rafId = requestAnimationFrame(() => {
        const node = this.el.nativeElement;
        const rect = node.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;
        const max = this.maxTilt();
        const rx = ((0.5 - y) * max * 2).toFixed(2);
        const ry = ((x - 0.5) * max * 2).toFixed(2);
        const s = this.liftScale();
        node.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
        node.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
        node.style.setProperty('--sheen', '1');
        node.style.transform = `perspective(950px) rotateX(${rx}deg) rotateY(${ry}deg) scale3d(${s}, ${s}, ${s})`;
      });
    });
  }

  @HostListener('pointerleave')
  onLeave(): void {
    if (!this.canHover) return;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    const node = this.el.nativeElement;
    node.style.setProperty('--sheen', '0');
    node.style.transform = '';
  }

  ngOnDestroy(): void {
    if (this.rafId) cancelAnimationFrame(this.rafId);
  }
}
