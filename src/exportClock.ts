// Seek the same Web Animations as the preview, without waiting for wall time.
// At each boundary let the wallpaper finish painting and create the next phase.
export class ExportClock {
  private time = 0;
  private active = new Map<Animation, { start: number; end: number }>();
  track(animation: Animation) {
    animation.pause();
    animation.currentTime = 0;
    this.active.set(animation, {
      start: this.time,
      end: this.time + Number(animation.effect!.getComputedTiming().endTime),
    });
    return animation;
  }
  async seek(target: number) {
    while (this.active.size) {
      let next = Infinity;
      for (const { end } of this.active.values()) next = Math.min(next, end);
      this.time = Math.min(target, next);
      for (const [animation, { start, end }] of this.active) {
        if (end <= this.time) {
          this.active.delete(animation);
          animation.finish();
        } else animation.currentTime = this.time - start;
      }
      if (next > target) break;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    this.time = target;
  }
}
