(function (root) {
  class DogSprite {
    /**
     * @param {HTMLElement} containerEl
     * @param {HTMLImageElement} imgEl
     * @param {object} manifest
     */
    constructor(containerEl, imgEl, manifest) {
      this.containerEl = containerEl;
      this.imgEl = imgEl;
      this.manifest = manifest;
      this.spriteUrls = {};
      this.currentState = null;
      this.currentFacing = null;

      for (const [stateName, spec] of Object.entries(manifest.states)) {
        this.spriteUrls[stateName] = `../../assets/dog/${spec.file}`;
      }
    }

    /**
     * Preload all SVG sprites at startup so state transitions never flicker.
     */
    preloadAll() {
      const promises = Object.values(this.spriteUrls).map(
        (url) =>
          new Promise((resolve) => {
            const img = new Image();
            img.onload = resolve;
            img.onerror = resolve;
            img.src = url;
          })
      );
      return Promise.all(promises);
    }

    /**
     * Update position, sprite image (only on state change), and facing flip.
     * @param {{ state: string, x: number, y: number, facing: 'left'|'right' }} snapshot
     */
    render(snapshot) {
      const px = Math.round(snapshot.x);
      const py = Math.round(snapshot.y);
      this.containerEl.style.transform = `translate3d(${px}px, ${py}px, 0)`;

      if (snapshot.state !== this.currentState) {
        const nextUrl = this.spriteUrls[snapshot.state] || this.spriteUrls.idle;
        if (nextUrl) {
          this.imgEl.src = nextUrl;
        }
        this.containerEl.classList.toggle('held', snapshot.state === 'held');
        this.currentState = snapshot.state;
      }

      if (snapshot.facing !== this.currentFacing) {
        this.imgEl.classList.toggle('face-left', snapshot.facing === 'left');
        this.currentFacing = snapshot.facing;
      }
    }
  }

  root.DogSpriteModule = { DogSprite };
})(window);
