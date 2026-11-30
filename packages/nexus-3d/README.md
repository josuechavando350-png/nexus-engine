# Nexus 3D

Escenas cinematográficas en 3D que se recorren con el scroll, para sitios de agencias de viajes, hoteles, inmobiliarias y despachos que quieren verse de lujo.

La cámara viaja entre planos conforme la persona baja por la página. Todo se dibuja en el navegador: no hay video ni fotos de fondo.

## Qué trae

| Pieza | Versión fija | Licencia | Para qué |
| --- | --- | --- | --- |
| three | 0.187.0 | MIT | Dibuja la escena 3D |
| @sparkjsdev/spark | 2.4.0 | MIT | Gaussian splats de World Labs: nubes, terreno o un escaneo real hecho con celular |
| gsap | 3.15.1 | Licencia estándar sin costo de Webflow | Scroll (ScrollTrigger) y textos que aparecen línea por línea (SplitText) |
| @fontsource/cormorant-garamond | 5.3.0 | OFL-1.1 | Títulos |
| @fontsource/instrument-sans | 5.3.0 | OFL-1.1 | Texto |

GSAP se puede usar en proyectos comerciales sin pagar. Su licencia solo prohíbe meterlo en una herramienta visual de animación sin código que compita con Webflow. Las licencias completas quedan en `dist/kit/vendor/LICENSES.txt` al construir.

## Cómo verlo

```bash
pnpm install
pnpm --filter @nexus/3d build
```

Eso arma `packages/nexus-3d/dist/kit/`, un sitio estático completo (demo, código compilado, librerías y fuentes) que se sube tal cual a cualquier hosting. Para abrirlo en tu computadora:

```bash
cd packages/nexus-3d/dist/kit && python3 -m http.server 8080
```

Y entra a `http://localhost:8080`. Tiene que ser por servidor: abriendo el archivo con doble clic, el navegador bloquea los módulos.

## Cómo se usa en un sitio de cliente

```ts
import { createCinematic, loadSplat, revealText, chooseQuality, readQualitySignals } from "@nexus/3d";

const quality = chooseQuality(readQualitySignals(window));
const stage = createCinematic({
  canvas: document.querySelector("#escena")!,
  track: document.querySelector("#main-content")!,
  quality,
  shots: [
    { id: "aerea", position: { x: 0, y: 40, z: 60 }, target: { x: 0, y: 0, z: 0 }, fov: 50 },
    { id: "recepcion", position: { x: 4, y: 2, z: 6 }, target: { x: 0, y: 1.5, z: 0 }, fov: 40 },
  ],
});

if (stage) stage.scene.add(loadSplat("/escaneos/recepcion.spz"));
else document.documentElement.classList.add("sin-3d"); // sin WebGL2: imagen fija

revealText(document.querySelectorAll("[data-reveal]"), { reducedMotion: !quality.animate });
```

- **Planos (`shots`)**: cada uno dice dónde está la cámara, a dónde mira y qué lente usa. El scroll del elemento `track` va del primero al último.
- **Escaneos reales**: `loadSplat` abre archivos `.spz`, `.ply`, `.splat`, `.ksplat` o `.sog`. Se hacen escaneando el lugar con un celular en apps de Gaussian splatting y se suben junto con la página.
- **Sin archivos 3D**: `cloudField`, `terrainField`, `towerField` y `starField` generan nubes, montañas con mar, torres de luces y cielo con código. Los colores los decide cada sitio. `cloudField` acepta claros (`clearings`) para que la cámara baje por un hueco entre las nubes.
- **Fondo**: el canvas es transparente; el color lo pone el CSS del sitio.

## Lo que ya cuida solo

- **Celular**: menos splats y resolución con tope de 1.5. Las nubes no se reducen, porque su costo es el área que cubren, no la cantidad.
- **Sin WebGL2**: `createCinematic` devuelve `null` y la página se queda con su imagen fija y todo el texto.
- **Movimiento reducido**: la cámara corta de plano en plano sin animar y los textos no se animan.
- **Pestaña oculta o canvas fuera de pantalla**: deja de dibujar para no gastar batería.
- **Textos**: lo que ya se ve al cargar aparece de inmediato. Si un equipo muy lento frena las animaciones, el texto se termina de mostrar a tiempo real; nunca se queda oculto.

## Antes de entregarlo a un cliente

- Spark pesa unos 2.9 MB sin comprimir. Sirve el sitio con compresión gzip o brotli, como hacen Vercel, Netlify y Hostinger.
- La demo se probó en Chrome con render por software (SwiftShader), en 390 px y en escritorio, con y sin movimiento reducido. Falta probarla en un celular real de gama baja antes de cobrarla.
- Los escaneos de un lugar real deben ser del cliente o tener permiso de uso.

## Pruebas

```bash
pnpm vitest run packages/nexus-3d
```

Cubren los planos de cámara, la elección de calidad, los campos de splats (repetibles, dentro de rango, claros sin nubes) y el contrato del paquete: versiones fijas, import map completo, sin fuentes ni scripts de servidores externos y accesibilidad básica de la demo.
