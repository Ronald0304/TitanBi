/**
- inicio.js — Portada de Titan BI v2.
-  1. Escala el escenario de diseño (1672×941) a la ventana: s = min(vw/1672, vh/941).
-  2. Pinta el cielo (estrellas + borde del planeta) y carga el video del brillo.
-  3. Llena el tablero de muestra con cifras reales de /api/publico/vitrina y /resumen.
-  4. Entrada en una sola línea de tiempo (GSAP): nav, titular por líneas, lede,
-     botones y el tablero que sube con sus piezas escalonadas.
-  5. Videos de las tarjetas: se cargan y reproducen solo cuando están en pantalla.
- Con «reducir movimiento» no hay entrada ni video.
 */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const cielo = window.TitanCielo;
  const reducir = cielo.reducir;
  const fmt = (n, d = 0) => new Intl.NumberFormat('es-BO', {
    minimumFractionDigits: d,
    maximumFractionDigits: d
  }).format(n);
  const MESES = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ];

  /* ---------- 1. Escenario escalado ---------- */
  const escenario = $('#escenario');
  const escalar = () => {
    const s = Math.min(document.documentElement.clientWidth / 1672, window.innerHeight / 941);
    escenario.style.setProperty('--s', s.toFixed(4));
  };
  escalar();
  window.addEventListener('resize', escalar);

  /* ---------- 2. Cielo ---------- */
  cielo.estrellas($('#estrellas-hero'));
  cielo.planeta($('#rim-hero'), { base: 0.30, radio: 0.58 });
  cielo.video($('#rim-video'));
  cielo.estrellas($('#estrellas-cta'), { semilla: 77 });
  cielo.planeta($('#rim-cta'), { base: 0.34, radio: 0.62, intensidad: 0.9 });

  /* ---------- Navegación móvil y sección activa ---------- */
  const nav = $('#nav');
  const botonNav = $('#nav-boton');
  botonNav.addEventListener('click', () => {
    const abierta = nav.toggleAttribute('data-abierta');
    botonNav.setAttribute('aria-expanded', abierta);
  });

  $$('#nav-menu a').forEach((a) => a.addEventListener('click', () => {
    nav.removeAttribute('data-abierta');
    botonNav.setAttribute('aria-expanded', 'false');
  }));

  const enlaces = $$('#nav-menu a');
  const secciones = enlaces.map((a) => $(a.getAttribute('href'))).filter(Boolean);
  const obsNav = new IntersectionObserver((entradas) => entradas.forEach((e) => {
    if (e.isIntersecting) {
      enlaces.forEach((a) => a.classList.toggle('activo', a.getAttribute('href') === '#' + e.target.id));
    }
  }), { rootMargin: '-45% 0px -50% 0px' });
  secciones.forEach((s) => obsNav.observe(s));

  /* ---------- 3. Cifras reales ---------- */
  const poner = (clave, texto) => $$(`[data-v="${clave}"]`).forEach((el) => {
    el.textContent = texto;
  });

  const variacion = (actual, previo, sel) => {
    if (!previo) return;
    const v = ((actual - previo) / previo) * 100;
    const el = $(`[data-var="${sel}"]`);
    if (!el) return;
    el.textContent = `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v), 1)} %`;
    el.className = `var ${v >= 0 ? 'sube' : 'baja'}`;
  };

  fetch('/api/publico/vitrina').then((r) => r.json()).then((d) => {
    poner('ingreso_12m', `USD ${fmt(d.ingreso_12m / 1e6)} M`);
    poner('contratos_12m', fmt(d.contratos_12m));
    poner('contratos', fmt(d.contratos));
    poner('alertas_abiertas', fmt(d.alertas_abiertas));
    poner('modelos_publicados', fmt(d.modelos_publicados));
    poner('mape_medio', fmt(d.mape_medio, 1));
    variacion(d.ingreso_12m, d.ingreso_12m_previo, 'ingreso');
    variacion(d.contratos_12m, d.contratos_12m_previo, 'contratos');

    if (d.cumplimiento && d.cumplimiento.pct !== null) {
      const p = Number(d.cumplimiento.pct);
      poner('cumplimiento', `${fmt(p, 1)} %`);
      const est = $('[data-v="cumpl-estado"]');
      est.textContent = p >= 98 ? 'En meta' : p >= 92 ? 'Observación' : 'Fuera de rango';
      est.className = p >= 92 ? 'sube' : 'baja';
    }

    const hasta = new Date(d.hasta + 'T12:00:00');
    $('#cal-mes').textContent = `${MESES[hasta.getMonth()]} ${hasta.getFullYear()}`;
    const desde = new Date(d.desde + 'T12:00:00');
    $('#cal-rango').textContent = `${MESES[desde.getMonth()].slice(0, 3)} ${desde.getFullYear()} – Hoy (mensual)`;
    $('[data-alertas]').hidden = !d.alertas_abiertas;

    // media móvil de 7 días: muestra la tendencia sin el ruido de un día puntual
    const crudo = d.diaria.map((x) => Number(x.fino));
    dibujarArea(crudo.map((_, i) => {
      const v = crudo.slice(Math.max(0, i - 6), i + 1);
      return v.reduce((a, b) => a + b, 0) / v.length;
    }).slice(6));

    const k = $('[data-contar="modelos"]');
    if (k) k.dataset.final = d.modelos_publicados;
  }).catch(() => dibujarArea([]));

  fetch('/api/publico/resumen').then((r) => r.json()).then(({ cifras }) => {
    const valores = {
      paises: cifras.paises,
      unidades: cifras.unidades,
      fino: cifras.fino_12m / 1000,
      trabajadores: cifras.trabajadores,
      destinos: cifras.destinos
    };
    $$('[data-contar]').forEach((el) => {
      if (valores[el.dataset.contar] !== undefined) el.dataset.final = valores[el.dataset.contar];
    });
    contar();
  }).catch(() => {});

  /** Gráfico de área violeta (SVG) con la producción diaria de contenido fino. */
  function dibujarArea(serie) {
    const svg = $('#area-muestra');
    if (!serie.length) {
      serie = Array.from({ length: 60 }, (_, i) => 1450 + Math.sin(i / 4) * 40);
    }

    const W = 600;
    const H = 170;
    const pad = 8;
    const bajo = Math.min(...serie);
    const alto = Math.max(...serie);
    const min = bajo - (alto - bajo) * 0.9;
    const max = alto + (alto - bajo) * 0.15;
    const x = (i) => (i / (serie.length - 1)) * W;
    const y = (v) => pad + (1 - (v - min) / (max - min || 1)) * (H - pad * 2 - 18);

    // curva suavizada (Catmull-Rom → Bézier)
    let d = `M0,${y(serie[0]).toFixed(1)}`;
    for (let i = 0; i < serie.length - 1; i++) {
      const p0 = serie[Math.max(0, i - 1)];
      const p1 = serie[i];
      const p2 = serie[i + 1];
      const p3 = serie[Math.min(serie.length - 1, i + 2)];
      const c1x = x(i) + (x(i + 1) - x(Math.max(0, i - 1))) / 6;
      const c1y = y(p1) + (y(p2) - y(p0)) / 6;
      const c2x = x(i + 1) - (x(Math.min(serie.length - 1, i + 2)) - x(i)) / 6;
      const c2y = y(p2) - (y(p3) - y(p1)) / 6;
      d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${x(i + 1).toFixed(1)},${y(p2).toFixed(1)}`;
    }

    const ultimo = serie.length - 1;
    const guias = [0.25, 0.5, 0.75]
      .map((f) => `<line x1="0" x2="${W}" y1="${(H * f).toFixed(0)}" y2="${(H * f).toFixed(0)}" stroke="rgba(247,247,248,.06)" stroke-dasharray="3 5"/>`)
      .join('');

    svg.innerHTML = `
      <defs>
        <linearGradient id="relleno-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#9312ff" stop-opacity=".55"/><stop offset="1" stop-color="#9312ff" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="trazo-area" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#7a1cf8"/><stop offset=".7" stop-color="#b46bff"/><stop offset="1" stop-color="#f0d6ff"/>
        </linearGradient>
      </defs>
      ${guias}
      <path d="${d} L${W},${H} L0,${H} Z" fill="url(#relleno-area)"/>
      <path class="trazo" d="${d}" fill="none" stroke="url(#trazo-area)" stroke-width="2.2" vector-effect="non-scaling-stroke"/>
      <circle cx="${x(ultimo)}" cy="${y(serie[ultimo])}" r="4" fill="#fff" stroke="#9312ff" stroke-width="3" vector-effect="non-scaling-stroke"/>`;

    const trazo = svg.querySelector('.trazo');
    if (!reducir && window.gsap) {
      const largo = trazo.getTotalLength();
      gsap.fromTo(
        trazo,
        { strokeDasharray: largo, strokeDashoffset: largo },
        { strokeDashoffset: 0, duration: 1.6, ease: 'expo.out', delay: 1.3 }
      );
    }
  }

  /** Cifras que cuentan desde cero al entrar en pantalla. */
  function contar() {
    $$('[data-contar]').forEach((el) => {
      const final = Number(el.dataset.final ?? el.textContent.replace(/\./g, ''));
      if (!Number.isFinite(final)) return;
      if (reducir || !window.gsap) {
        el.textContent = fmt(final);
        return;
      }
      const estado = { v: 0 };
      gsap.to(estado, {
        v: final,
        duration: 1.6,
        ease: 'expo.out',
        scrollTrigger: { trigger: el, start: 'top 88%', once: true },
        onUpdate: () => {
          el.textContent = fmt(estado.v);
        }
      });
    });
  }

  /* ---------- 5. Videos solo en pantalla ---------- */
  const obsVideo = new IntersectionObserver((entradas) => entradas.forEach((e) => {
    const v = e.target.querySelector('video');
    if (!v) return;
    if (e.isIntersecting && !reducir) {
      if (!v.src && v.dataset.src) v.src = v.dataset.src;
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }), { threshold: 0.2 });

  $$('.actor, .baldosa, .ventaja-tarjeta.grande').forEach((el) => obsVideo.observe(el));

  /* ---------- 4. Entrada ---------- */
  if (reducir || !window.gsap) {
    document.documentElement.classList.remove('js-anima');
    return;
  }

  gsap.registerPlugin(ScrollTrigger);
  const lineas = $$('.titular .linea');
  const piezas = ['.muestra-lateral', '.muestra-barra', '.tarjeta-m'];

  document.fonts.ready.then(() => {
    const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
    if (!cielo.esTelefono()) tl.set('.titular', { autoAlpha: 1 }, 0);
    tl.fromTo('#nav', { autoAlpha: 0, y: -18 }, { autoAlpha: 1, y: 0, duration: 0.9 })
      // Escritorio: el titular se descubre línea por línea. Teléfono: las líneas fluyen
      // en un mismo párrafo, así que entra como un solo bloque.
      .fromTo(
        cielo.esTelefono() ? $$('.titular') : lineas,
        { autoAlpha: 0, clipPath: 'inset(0 0 100% 0)', y: 46 },
        { autoAlpha: 1, clipPath: 'inset(0 0 -20% 0)', y: 0, duration: 1.1, stagger: 0.12, clearProps: 'clipPath,transform' },
        0.15
      )
      .fromTo('.lede', { autoAlpha: 0, y: 16, filter: 'blur(6px)' }, { autoAlpha: 1, y: 0, filter: 'blur(0px)', duration: 0.9 }, 0.55)
      .fromTo('.hero .hero-acciones', { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.8 }, 0.68)
      .fromTo('.muestra', { autoAlpha: 0, y: 140 }, { autoAlpha: 1, y: 0, duration: 1.4 }, 0.75)
      .from(piezas.map((s) => $$(s, $('#muestra'))).flat(), { autoAlpha: 0, y: 18, duration: 0.8, stagger: 0.07 }, 1.05);
  });

  // Las tarjetas de las secciones aparecen en bloque al entrar (una sola vez).
  ScrollTrigger.batch('[data-revelar]', {
    start: 'top 90%',
    once: true,
    onEnter: (lote) => gsap.fromTo(
      lote,
      { autoAlpha: 0, y: 28 },
      { autoAlpha: 1, y: 0, duration: 1, ease: 'expo.out', stagger: 0.06 }
    )
  });
})();