/**
- cielo.js — Fondo «Royal Violet» compartido por la portada, el acceso y el panel.
-   · Estrellas: puntos blancos procedurales en un <canvas> (estáticos).
-   · Borde del planeta: se pinta en un <canvas> a partir de una pequeña tabla
-     de color polar (respaldo inmediato y en teléfonos).
-   · En escritorio se superpone el video del brillo con mix-blend-mode: screen,
-     que aparece en 0,8 s cuando está listo. Nada del cielo se anima por código:
-     solo el video lo mueve.
- Uso: TitanCielo.estrellas(canvas) · TitanCielo.planeta(canvas, opciones) · TitanCielo.video(video)
 */
(function () {
  'use strict';

  const reducir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esTelefono = () => window.matchMedia('(max-width: 900px), (orientation: portrait)').matches;

  /** Generador pseudoaleatorio con semilla: las estrellas no «saltan» al redimensionar. */
  function azar(semilla) {
    let s = semilla >>> 0;

    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function ajustar(canvas) {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    return { ctx, w: r.width, h: r.height };
  }

  /** Campo de estrellas: densidad ≈ 1 estrella cada 2.600 px². */
  function estrellas(canvas, { densidad = 1, semilla = 241 } = {}) {
    const dibujar = () => {
      const { ctx, w, h } = ajustar(canvas);
      ctx.clearRect(0, 0, w, h);
      const al = azar(semilla);
      const n = Math.round((w * h) / 2600 * densidad);

      for (let i = 0; i < n; i++) {
        const x = al() * w;
        const y = al() * h;
        const brillo = al();
        const r = brillo > 0.985 ? 1.4 : brillo > 0.9 ? 0.95 : 0.55;
        ctx.globalAlpha = 0.25 + al() * 0.65;
        ctx.fillStyle = brillo > 0.97 ? '#e9dcff' : '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();

        if (brillo > 0.993) { // algunas estrellas con destello
          ctx.globalAlpha = 0.18;
          ctx.fillRect(x - 4, y - 0.3, 8, 0.6);
          ctx.fillRect(x - 0.3, y - 4, 0.6, 8);
        }
      }

      ctx.globalAlpha = 1;
    };

    dibujar();
    observar(canvas, dibujar);
  }

  /* Tabla de color polar: t = 0 en el centro del arco, 1 en los extremos. */
  const TABLA = [
    [0.00, [255, 214, 255], 1.00],
    [0.10, [236, 120, 255], 0.95],
    [0.28, [176, 48, 255], 0.85],
    [0.50, [134, 20, 246], 0.60],
    [0.75, [96, 16, 200], 0.30],
    [1.00, [60, 10, 140], 0.00]
  ];

  function color(t) {
    for (let i = 1; i < TABLA.length; i++) {
      if (t <= TABLA[i][0]) {
        const [t0, c0, a0] = TABLA[i - 1];
        const [t1, c1, a1] = TABLA[i];
        const k = (t - t0) / (t1 - t0);

        return {
          c: c0.map((v, j) => Math.round(v + (c1[j] - v) * k)),
          a: a0 + (a1 - a0) * k
        };
      }
    }

    return { c: TABLA[TABLA.length - 1][1], a: 0 };
  }

  /**
- Borde del planeta (respaldo del video). El planeta cuelga desde arriba: su punto
- más bajo queda en «base» (fracción de la altura) y el radio es «radio» veces el
- ancho. Halo exterior por capas, disco oscuro encima y rayos de luz estáticos.
   */
  function planeta(canvas, { base = 0.30, radio = 0.58, intensidad = 1, rayos = true } = {}) {
    const dibujar = () => {
      const { ctx, w, h } = ajustar(canvas);
      ctx.clearRect(0, 0, w, h);
      if (w < 4 || h < 4) return; // oculto: se redibuja al aparecer
      const R = w * radio;
      const cx = w / 2;
      const cy = h * base - R; // centro por encima del lienzo
      const ap = Math.acos(Math.max(-1, Math.min(1, -cy / R))) + 0.04; // hasta donde el arco toca y = 0
      const pasos = 160;
      const tramo = (i) => {
        const a0 = Math.PI / 2 - ap + (2 * ap * i) / pasos;
        return [a0, a0 + (2 * ap) / pasos + 0.002, Math.abs((i + 0.5) / pasos - 0.5) * 2];
      };
      ctx.lineCap = 'round';

      // 1) halo por capas (de difuso a nítido)
      for (const capa of [
        { ancho: 120, alfa: 0.07 },
        { ancho: 60, alfa: 0.14 },
        { ancho: 26, alfa: 0.3 },
        { ancho: 9, alfa: 0.65 },
        { ancho: 3, alfa: 1 }
      ]) {
        for (let i = 0; i < pasos; i++) {
          const [a0, a1, t] = tramo(i);
          const { c, a } = color(t);
          ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${(a * capa.alfa * intensidad).toFixed(3)})`;
          ctx.lineWidth = capa.ancho * (1 - t * 0.6);
          ctx.beginPath();
          ctx.arc(cx, cy, R, a0, a1);
          ctx.stroke();
        }
      }

      // 2) disco del planeta: oscuro con plasma violeta junto al borde
      const g = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.78, 'rgba(14,2,30,1)');
      g.addColorStop(0.95, 'rgba(90,20,170,0.9)');
      g.addColorStop(1, 'rgba(200,120,255,0.95)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, R - 1, 0, Math.PI * 2);
      ctx.fill();

      // 3) núcleo blanco en el punto más bajo
      const n = ctx.createRadialGradient(cx, h * base, 0, cx, h * base, w * 0.16);
      n.addColorStop(0, `rgba(255,240,255,${0.9 * intensidad})`);
      n.addColorStop(0.25, `rgba(214,130,255,${0.45 * intensidad})`);
      n.addColorStop(1, 'rgba(147,18,255,0)');
      ctx.fillStyle = n;
      ctx.beginPath();
      ctx.ellipse(cx, h * base, w * 0.16, w * 0.035, 0, 0, Math.PI * 2);
      ctx.fill();

      // 4) rayos de luz que salen del borde (estáticos)
      if (rayos) {
        const lista = [
          [-0.42, 0.10, 0.40],
          [-0.22, 0.12, 0.62],
          [-0.11, 0.06, 0.6],
          [0, 0.0, 0.48],
          [0.07, 0.07, 0.4],
          [0.17, 0.12, 0.56],
          [0.40, 0.10, 0.36]
        ];

        for (const [dx, desde, largo] of lista) {
          const x0 = cx + dx * w * 0.5;
          const y0 = h * base - Math.abs(dx) * h * 0.08 + desde * h * 0.1;
          const ang = Math.atan2(1, dx * 2.2);
          const x1 = x0 + Math.cos(ang) * largo * h * 0.5 * (Math.abs(dx) > 0.3 ? 2.2 : 1);
          const y1 = y0 + Math.sin(ang) * largo * h * 0.5 * (Math.abs(dx) > 0.3 ? 0.35 : 1);
          const lg = ctx.createLinearGradient(x0, y0, x1, y1);
          lg.addColorStop(0, 'rgba(200,140,255,0)');
          lg.addColorStop(0.85, `rgba(225,190,255,${0.7 * intensidad})`);
          lg.addColorStop(1, 'rgba(255,255,255,1)');
          ctx.strokeStyle = lg;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
      }
    };

    dibujar();
    observar(canvas, dibujar);
  }

  /** Video del brillo (solo escritorio y sin «reducir movimiento»). Aparece al estar listo. */
  function video(el) {
    if (!el) return;
    if (reducir || esTelefono()) {
      el.remove();
      return;
    }

    el.muted = true;
    el.loop = true;
    el.playsInline = true;
    const listo = () => {
      el.classList.add('listo');
      el.play().catch(() => {});
    };
    el.addEventListener('canplay', listo, { once: true });
    if (!el.src) el.src = el.dataset.src;
    el.load();
  }

  function observar(el, fn) {
    let espera;
    const alCambiar = () => {
      clearTimeout(espera);
      espera = setTimeout(fn, 120);
    };

    if ('ResizeObserver' in window) {
      new ResizeObserver(alCambiar).observe(el);
    } else {
      window.addEventListener('resize', alCambiar);
    }
  }

  window.TitanCielo = { estrellas, planeta, video, reducir, esTelefono };
})();