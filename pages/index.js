import { useEffect, useMemo, useRef, useState } from "react";
import { useSession, signIn, signOut } from "next-auth/react";

const materias = [
  "Derecho Civil",
  "Derecho Procesal",
  "Derecho Constitucional",
  "Derecho Penal",
  "Derecho Laboral",
  "Derecho Familia",
  "Derecho Comercial",
  "Derecho Administrativo",
];

// ===== Mapa conceptual: diseño en árbol + dibujo SVG =====
const MAPA_NODE_W = 190;
const MAPA_GAP_X = 120;
const MAPA_ROW_H = 80;
const MAPA_PAD = 24;
const MAPA_LINE_H = 15;

function partirTexto(texto, maxChars, maxLineas) {
  const palabras = String(texto || "").split(/\s+/).filter(Boolean);
  const lineas = [];
  let actual = "";

  palabras.forEach((palabra) => {
    const p = palabra.length > maxChars ? palabra.slice(0, maxChars - 1) + "…" : palabra;
    if (actual && (actual + " " + p).length > maxChars) {
      lineas.push(actual);
      actual = p;
    } else {
      actual = actual ? actual + " " + p : p;
    }
  });
  if (actual) lineas.push(actual);

  if (lineas.length > maxLineas) {
    const recortadas = lineas.slice(0, maxLineas);
    const ultima = recortadas[maxLineas - 1];
    recortadas[maxLineas - 1] =
      (ultima.length >= maxChars ? ultima.slice(0, maxChars - 1) : ultima) + "…";
    return recortadas;
  }
  return lineas;
}

function calcularLayoutMapa(nodosEntrada) {
  const nodos = (Array.isArray(nodosEntrada) ? nodosEntrada : []).filter(
    (n) => n && n.id && n.texto
  );
  if (!nodos.length) return null;

  const porId = new Map(nodos.map((n) => [n.id, n]));
  const raiz = nodos.find((n) => !n.padre || !porId.has(n.padre)) || nodos[0];

  const hijos = new Map();
  nodos.forEach((n) => {
    if (n.id === raiz.id) return;
    const padreId =
      n.padre && porId.has(n.padre) && n.padre !== n.id ? n.padre : raiz.id;
    if (!hijos.has(padreId)) hijos.set(padreId, []);
    hijos.get(padreId).push(n);
  });

  const visitados = new Set();
  const posiciones = [];
  const aristas = [];
  let fila = 0;
  let maxProf = 0;

  function colocar(nodo, prof) {
    visitados.add(nodo.id);
    maxProf = Math.max(maxProf, prof);

    const pos = {
      nodo,
      prof,
      fila: 0,
      lineas: partirTexto(nodo.texto, 24, 3),
    };
    posiciones.push(pos);

    const hijosPos = [];
    (hijos.get(nodo.id) || []).forEach((h) => {
      if (visitados.has(h.id)) return;
      const p = colocar(h, prof + 1);
      aristas.push({ desde: pos, hasta: p, etiqueta: h.relacion || "" });
      hijosPos.push(p);
    });

    if (!hijosPos.length) {
      pos.fila = fila;
      fila += 1;
    } else {
      pos.fila = (hijosPos[0].fila + hijosPos[hijosPos.length - 1].fila) / 2;
    }
    return pos;
  }

  colocar(raiz, 0);

  const ancho =
    MAPA_PAD * 2 + (maxProf + 1) * MAPA_NODE_W + maxProf * MAPA_GAP_X;
  const alto = MAPA_PAD * 2 + fila * MAPA_ROW_H;

  return { posiciones, aristas, ancho, alto };
}

const MAPA_COLORES = [
  { fill: "#6e2631", stroke: "#4a1a22", text: "#ffffff" },
  { fill: "#f0c5cc", stroke: "#d8aeb4", text: "#30191b" },
  { fill: "#f6e7c8", stroke: "#cda86a", text: "#3b2a12" },
  { fill: "#ffffff", stroke: "#e4d4d7", text: "#251c16" },
];

function MapaSVG({ nodos, zoom, esClicable, onNodoClick }) {
  const layout = useMemo(() => calcularLayoutMapa(nodos), [nodos]);

  if (!layout) {
    return <p className="muted">Este mapa no tiene contenido.</p>;
  }

  const { posiciones, aristas, ancho, alto } = layout;
  const centroY = (p) => MAPA_PAD + p.fila * MAPA_ROW_H + MAPA_ROW_H / 2;
  const xIzq = (p) => MAPA_PAD + p.prof * (MAPA_NODE_W + MAPA_GAP_X);

  return (
    <div className="mapaScroll">
      <svg
        width={ancho * zoom}
        height={alto * zoom}
        viewBox={`0 0 ${ancho} ${alto}`}
        role="img"
        aria-label="Mapa conceptual"
      >
        {aristas.map((a, idx) => {
          const x1 = xIzq(a.desde) + MAPA_NODE_W;
          const y1 = centroY(a.desde);
          const x2 = xIzq(a.hasta);
          const y2 = centroY(a.hasta);
          const xm = (x1 + x2) / 2;
          const etiqueta =
            a.etiqueta.length > 20 ? a.etiqueta.slice(0, 19) + "…" : a.etiqueta;

          return (
            <g key={"e" + idx}>
              <path
                d={`M${x1},${y1} C${xm},${y1} ${xm},${y2} ${x2},${y2}`}
                fill="none"
                stroke="#b99aa0"
                strokeWidth="1.6"
              />
              {etiqueta && (
                <>
                  <text
                    x={xm}
                    y={(y1 + y2) / 2 + 4}
                    textAnchor="middle"
                    fontSize="11"
                    fontStyle="italic"
                    fill="#ffffff"
                    stroke="#ffffff"
                    strokeWidth="5"
                    strokeLinejoin="round"
                    fontFamily="Inter, Arial, sans-serif"
                  >
                    {etiqueta}
                  </text>
                  <text
                    x={xm}
                    y={(y1 + y2) / 2 + 4}
                    textAnchor="middle"
                    fontSize="11"
                    fontStyle="italic"
                    fill="#8b5b64"
                    fontFamily="Inter, Arial, sans-serif"
                  >
                    {etiqueta}
                  </text>
                </>
              )}
            </g>
          );
        })}

        {posiciones.map((p) => {
          const color = MAPA_COLORES[Math.min(p.prof, MAPA_COLORES.length - 1)];
          const h = 22 + p.lineas.length * MAPA_LINE_H;
          const x = xIzq(p);
          const y = centroY(p) - h / 2;
          const clicable = esClicable ? esClicable(p.nodo) : false;
          const inicioTexto =
            (h - p.lineas.length * MAPA_LINE_H) / 2 + MAPA_LINE_H * 0.78;

          return (
            <g
              key={p.nodo.id}
              transform={`translate(${x}, ${y})`}
              style={{ cursor: clicable ? "pointer" : "default" }}
              onClick={clicable ? () => onNodoClick(p.nodo) : undefined}
            >
              <title>{p.nodo.texto}</title>
              <rect
                width={MAPA_NODE_W}
                height={h}
                rx="12"
                fill={color.fill}
                stroke={clicable ? "#cda86a" : color.stroke}
                strokeWidth={clicable ? 2.5 : 1.5}
              />
              <text
                textAnchor="middle"
                fontSize="13"
                fontWeight={p.prof === 0 ? 700 : 500}
                fill={color.text}
                fontFamily="Inter, Arial, sans-serif"
              >
                {p.lineas.map((linea, i) => (
                  <tspan
                    key={i}
                    x={MAPA_NODE_W / 2}
                    y={inicioTexto + i * MAPA_LINE_H}
                  >
                    {linea}
                  </tspan>
                ))}
              </text>
              {clicable && (
                <g>
                  <circle cx={MAPA_NODE_W - 4} cy={4} r="9" fill="#cda86a" />
                  <text
                    x={MAPA_NODE_W - 4}
                    y={8}
                    textAnchor="middle"
                    fontSize="13"
                    fontWeight="700"
                    fill="#30191b"
                  >
                    +
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ===== Mapa conceptual: exportar a imagen (PNG) y PDF =====
function escXml(texto) {
  return String(texto)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function construirSvgMapa(nodos, titulo) {
  const layout = calcularLayoutMapa(nodos);
  if (!layout) return null;

  const { posiciones, aristas, ancho: anchoMapa, alto: altoMapa } = layout;
  const ancho = Math.max(anchoMapa, 760);
  const top = titulo ? 60 : 0;
  const alto = altoMapa + top;
  const fuente = "Arial, Helvetica, sans-serif";

  const centroY = (p) => MAPA_PAD + p.fila * MAPA_ROW_H + MAPA_ROW_H / 2;
  const xIzq = (p) => MAPA_PAD + p.prof * (MAPA_NODE_W + MAPA_GAP_X);

  const partes = [];

  aristas.forEach((a) => {
    const x1 = xIzq(a.desde) + MAPA_NODE_W;
    const y1 = centroY(a.desde);
    const x2 = xIzq(a.hasta);
    const y2 = centroY(a.hasta);
    const xm = (x1 + x2) / 2;
    const etiqueta =
      a.etiqueta.length > 20 ? a.etiqueta.slice(0, 19) + "…" : a.etiqueta;

    partes.push(
      `<path d="M${x1},${y1} C${xm},${y1} ${xm},${y2} ${x2},${y2}" fill="none" stroke="#b99aa0" stroke-width="1.6"/>`
    );
    if (etiqueta) {
      const ty = (y1 + y2) / 2 + 4;
      partes.push(
        `<text x="${xm}" y="${ty}" text-anchor="middle" font-size="11" font-style="italic" fill="#ffffff" stroke="#ffffff" stroke-width="5" stroke-linejoin="round" font-family="${fuente}">${escXml(etiqueta)}</text>`
      );
      partes.push(
        `<text x="${xm}" y="${ty}" text-anchor="middle" font-size="11" font-style="italic" fill="#8b5b64" font-family="${fuente}">${escXml(etiqueta)}</text>`
      );
    }
  });

  posiciones.forEach((p) => {
    const color = MAPA_COLORES[Math.min(p.prof, MAPA_COLORES.length - 1)];
    const h = 22 + p.lineas.length * MAPA_LINE_H;
    const x = xIzq(p);
    const y = centroY(p) - h / 2;
    const inicio = (h - p.lineas.length * MAPA_LINE_H) / 2 + MAPA_LINE_H * 0.78;

    const tspans = p.lineas
      .map(
        (linea, i) =>
          `<tspan x="${MAPA_NODE_W / 2}" y="${inicio + i * MAPA_LINE_H}">${escXml(linea)}</tspan>`
      )
      .join("");

    partes.push(
      `<g transform="translate(${x} ${y})">` +
        `<rect width="${MAPA_NODE_W}" height="${h}" rx="12" fill="${color.fill}" stroke="${color.stroke}" stroke-width="1.5"/>` +
        `<text text-anchor="middle" font-size="13" font-weight="${p.prof === 0 ? 700 : 500}" fill="${color.text}" font-family="${fuente}">${tspans}</text>` +
        `</g>`
    );
  });

  const tituloCorto =
    titulo && titulo.length > 70 ? titulo.slice(0, 69) + "…" : titulo;

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}">` +
    `<rect width="${ancho}" height="${alto}" fill="#ffffff"/>` +
    (tituloCorto
      ? `<text x="24" y="38" font-size="20" font-weight="700" fill="#6e2631" font-family="Georgia, serif">${escXml(tituloCorto)}</text>`
      : "") +
    `<g transform="translate(0 ${top})">${partes.join("")}</g>` +
    `</svg>`;

  return { svg, ancho, alto };
}

function svgACanvas(dibujo, escalaDeseada) {
  const { svg, ancho, alto } = dibujo;
  const maxPixeles = 12000000;
  const escala = Math.max(
    0.4,
    Math.min(escalaDeseada, Math.sqrt(maxPixeles / (ancho * alto)))
  );

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(ancho * escala);
      canvas.height = Math.round(alto * escala);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve({ canvas, ancho, alto });
    };
    img.onerror = () =>
      reject(new Error("No se pudo preparar la imagen del mapa."));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}

function canvasABlob(canvas, tipo, calidad) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("No se pudo crear el archivo.")),
      tipo,
      calidad
    );
  });
}

function descargarBlob(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function nombreArchivoSeguro(texto) {
  return (
    String(texto || "mapa")
      .replace(/[\\/:*?"<>|]+/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "mapa"
  );
}

// PDF mínimo: una imagen JPEG por página (sin librerías externas)
function crearPdfDesdeJpegs(paginas) {
  const enc = new TextEncoder();
  const trozos = [];
  const offsets = [];
  let largo = 0;

  const agregar = (dato) => {
    const bytes = typeof dato === "string" ? enc.encode(dato) : dato;
    trozos.push(bytes);
    largo += bytes.length;
  };
  const iniciarObjeto = (n) => {
    offsets[n] = largo;
    agregar(`${n} 0 obj\n`);
  };

  agregar("%PDF-1.4\n");

  iniciarObjeto(1);
  agregar("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  const kids = paginas.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  iniciarObjeto(2);
  agregar(`<< /Type /Pages /Kids [${kids}] /Count ${paginas.length} >>\nendobj\n`);

  paginas.forEach((pg, i) => {
    const nPagina = 3 + i * 3;
    const nContenido = nPagina + 1;
    const nImagen = nPagina + 2;
    const w = Math.round(pg.w);
    const h = Math.round(pg.h);

    iniciarObjeto(nPagina);
    agregar(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] ` +
        `/Resources << /XObject << /Im0 ${nImagen} 0 R >> >> /Contents ${nContenido} 0 R >>\nendobj\n`
    );

    const contenido = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    iniciarObjeto(nContenido);
    agregar(`<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream\nendobj\n`);

    iniciarObjeto(nImagen);
    agregar(
      `<< /Type /XObject /Subtype /Image /Width ${pg.pxW} /Height ${pg.pxH} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpeg.length} >>\nstream\n`
    );
    agregar(pg.jpeg);
    agregar("\nendstream\nendobj\n");
  });

  const totalObjetos = 3 + paginas.length * 3;
  const inicioXref = largo;
  let xref = `xref\n0 ${totalObjetos}\n0000000000 65535 f \n`;
  for (let n = 1; n < totalObjetos; n++) {
    xref += String(offsets[n]).padStart(10, "0") + " 00000 n \n";
  }
  agregar(xref);
  agregar(
    `trailer\n<< /Size ${totalObjetos} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`
  );

  const resultado = new Uint8Array(largo);
  let pos = 0;
  trozos.forEach((t) => {
    resultado.set(t, pos);
    pos += t.length;
  });
  return resultado;
}

export default function Home() {
  const { data: session, status } = useSession();
  const [materia, setMateria] = useState("Derecho Civil");
  const [titulo, setTitulo] = useState("");
  const [apunte, setApunte] = useState("");
  const [archivo, setArchivo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [recursos, setRecursos] = useState([]);
  const [flashcards, setFlashcards] = useState([]);
  const [flashIndex, setFlashIndex] = useState(0);
const [mostrarReverso, setMostrarReverso] = useState(false);
  const [i, setI] = useState(0);
  const [sel, setSel] = useState("");
  const [show, setShow] = useState(false);
  const [saved, setSaved] = useState([]);
  const [vista, setVista] = useState("flashcards");
const [examenIniciado, setExamenIniciado] = useState(false);
const [preguntaActual, setPreguntaActual] = useState(0);
const [mostrarTexto, setMostrarTexto] = useState(false);
const [preguntasOrales, setPreguntasOrales] = useState([]);
const [respuestasOrales, setRespuestasOrales] = useState([]);
const [grabando, setGrabando] = useState(false);
const [transcripcionActual, setTranscripcionActual] = useState("");
const [vozNoSoportada, setVozNoSoportada] = useState(false);
const [evaluandoOral, setEvaluandoOral] = useState(false);
const [informeOral, setInformeOral] = useState(null);
const [mostrarVideoIntro, setMostrarVideoIntro] = useState(false);
const [mapa, setMapa] = useState(null);
const [mapaVista, setMapaVista] = useState("general");
const [zoomMapa, setZoomMapa] = useState(1);
const [descargandoMapa, setDescargandoMapa] = useState(false);
const recognitionRef = useRef(null);
const textoFinalRef = useRef("");
  useEffect(() => {
    if (status === "authenticated") {
      fetch("/api/documentos")
        .then((res) => res.json())
        .then((data) => setSaved(data.documentos || []))
        .catch(() => setSaved([]));
    }
  }, [status]);

  const current = recursos[i];
  const score = useMemo(() => recursos.filter((r) => r._ok).length, [recursos]);

  function normal(x) {
    return String(x || "").trim().toLowerCase();
  }

  async function cargarArchivo(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    setArchivo(file);
    setError("");

    const nombreSinExtension = file.name.replace(/\.[^/.]+$/, "");
    if (!titulo.trim()) setTitulo(nombreSinExtension);

    if (file.type === "text/plain" || file.name.endsWith(".txt")) {
      const text = await file.text();
      setApunte(text);
    }
  }

  async function generar() {
    setError("");
    setLoading(true);
    setRecursos([]);
    setI(0);
    setSel("");
    setShow(false);

    try {
      if (!archivo && apunte.trim().length < 200) {
        throw new Error("Sube un PDF/Word/TXT o pega al menos 200 caracteres.");
      }

      const formData = new FormData();
      formData.append("materia", materia);
      formData.append("titulo", titulo);
      formData.append("apunte", apunte);

      if (archivo) {
        formData.append("archivo", archivo);
      }

      const res = await fetch("/api/generar", {
        method: "POST",
        body: formData,
      });

     const data = await res.json();

if (!res.ok)
  throw new Error(data.error || "No se pudo generar el quiz.");

const lista = data.recursos || [];
const cards = data.flashcards || [];
const oral = data.preguntas_orales || [];

setRecursos(lista);
setFlashcards(cards);
setPreguntasOrales(oral);

setFlashIndex(0);
setMostrarReverso(false);

setExamenIniciado(false);
setPreguntaActual(0);
setRespuestasOrales([]);
setTranscripcionActual("");
setInformeOral(null);

try {
  const resGuardar = await fetch("/api/documentos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      materia,
      titulo: titulo || archivo?.name || "Documento sin título",
      archivo: archivo?.name || null,
      recursos: lista,
      flashcards: cards,
      preguntas_orales: oral,
    }),
  });

  const nuevo = await resGuardar.json();

  if (resGuardar.ok) {
    setSaved((prev) => [nuevo, ...prev]);
  }
} catch (e) {
  // Si falla el guardado en la nube, el usuario igual puede usar
  // los recursos recién generados en esta sesión.
}
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  function responder(k) {
    if (show) return;

    setSel(k);
    setShow(true);

    setRecursos((prev) =>
      prev.map((r, idx) =>
        idx === i ? { ...r, _ok: normal(k) === normal(r.respuesta_correcta) } : r
      )
    );
  }

  function siguiente() {
    setSel("");
    setShow(false);
    setI((v) => v + 1);
  }

  async function generarMapa() {
    setError("");
    setLoading(true);
    setMapa(null);
    setMapaVista("general");
    setZoomMapa(1);

    try {
      if (!archivo && apunte.trim().length < 200) {
        throw new Error("Sube un PDF/Word/TXT o pega al menos 200 caracteres.");
      }

      const formData = new FormData();
      formData.append("materia", materia);
      formData.append("titulo", titulo);
      formData.append("apunte", apunte);

      if (archivo) {
        formData.append("archivo", archivo);
      }

      const res = await fetch("/api/mapa-conceptual", {
        method: "POST",
        body: formData,
      });

      const textoRespuesta = await res.text();
      let data;

      try {
        data = JSON.parse(textoRespuesta);
      } catch (e) {
        throw new Error(
          "El mapa tardó demasiado en generarse o el servidor falló. Intenta de nuevo, o prueba con un documento más corto."
        );
      }

      if (!res.ok) {
        throw new Error(data.error || "No se pudo generar el mapa conceptual.");
      }

      setMapa(data.mapa);

      try {
        const resGuardar = await fetch("/api/documentos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            materia,
            titulo: titulo || archivo?.name || "Documento sin título",
            archivo: archivo?.name || null,
            mapa: data.mapa,
          }),
        });

        const nuevo = await resGuardar.json();

        if (resGuardar.ok) {
          setSaved((prev) => [nuevo, ...prev]);
        }
      } catch (e) {
        // si falla el guardado, el mapa igual queda visible en esta sesión
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  function listaDeMapas() {
    return [
      { sub: "Mapa general", nodos: mapa?.mapa_general?.nodos },
      ...(mapa?.temas || []).map((t) => ({ sub: t.titulo, nodos: t.nodos })),
    ];
  }

  async function descargarMapasPdf(modo) {
    if (!mapa) return;
    setDescargandoMapa(true);
    setError("");

    try {
      const base = mapa.titulo || titulo || "Mapa conceptual";
      const todos = listaDeMapas();
      const indiceActual = mapaVista === "general" ? 0 : mapaVista + 1;
      const lista = modo === "todos" ? todos : [todos[indiceActual]];

      const paginas = [];
      for (const m of lista) {
        const dibujo = construirSvgMapa(m.nodos, `${base} — ${m.sub}`);
        if (!dibujo) continue;

        const { canvas, ancho, alto } = await svgACanvas(dibujo, 1.5);
        const blob = await canvasABlob(canvas, "image/jpeg", 0.92);
        const bytes = new Uint8Array(await blob.arrayBuffer());

        paginas.push({
          jpeg: bytes,
          pxW: canvas.width,
          pxH: canvas.height,
          w: ancho,
          h: alto,
        });
      }

      if (!paginas.length) {
        throw new Error("No hay mapas para descargar.");
      }

      const pdf = crearPdfDesdeJpegs(paginas);
      const sufijo = modo === "todos" ? "" : " - " + todos[indiceActual].sub;

      descargarBlob(
        new Blob([pdf], { type: "application/pdf" }),
        nombreArchivoSeguro(base + sufijo) + ".pdf"
      );
    } catch (e) {
      setError(e.message || "No se pudo descargar el PDF.");
    } finally {
      setDescargandoMapa(false);
    }
  }

  async function descargarMapaPng() {
    if (!mapa) return;
    setDescargandoMapa(true);
    setError("");

    try {
      const base = mapa.titulo || titulo || "Mapa conceptual";
      const m = listaDeMapas()[mapaVista === "general" ? 0 : mapaVista + 1];
      const dibujo = construirSvgMapa(m.nodos, `${base} — ${m.sub}`);

      if (!dibujo) {
        throw new Error("Este mapa no tiene contenido para descargar.");
      }

      const { canvas } = await svgACanvas(dibujo, 2);
      const blob = await canvasABlob(canvas, "image/png");
      descargarBlob(blob, nombreArchivoSeguro(base + " - " + m.sub) + ".png");
    } catch (e) {
      setError(e.message || "No se pudo descargar la imagen.");
    } finally {
      setDescargandoMapa(false);
    }
  }

  function abrirTemaDelMapa(nodo) {
    if (Number.isInteger(nodo.tema) && mapa?.temas?.[nodo.tema]) {
      setMapaVista(nodo.tema);
    }
  }

  function cargarGuardado(item) {
    setMateria(item.materia);
    setTitulo(item.titulo);
    setRecursos(item.recursos);
    setFlashcards(Array.isArray(item.flashcards) ? item.flashcards : []);
    setPreguntasOrales(Array.isArray(item.preguntas_orales) ? item.preguntas_orales : []);
    setI(0);
    setSel("");
    setShow(false);
    setExamenIniciado(false);
    setPreguntaActual(0);
    setRespuestasOrales([]);
    setTranscripcionActual("");
    setInformeOral(null);
    setMapa(item.mapa || null);
    setMapaVista("general");
    setZoomMapa(1);
    window.scrollTo(0, 0);
  }
async function eliminarGuardado(id) {
  if (!window.confirm("¿Eliminar este documento de la biblioteca?")) return;

  try {
    await fetch(`/api/documentos?id=${id}`, { method: "DELETE" });
  } catch (e) {
    // seguimos igual quitándolo de la vista aunque falle la red
  }

  setSaved((prev) => prev.filter((item) => item.id !== id));
}
  function limpiar() {
    setTitulo("");
    setApunte("");
    setArchivo(null);
    setRecursos([]);
    setError("");
    setI(0);
    setSel("");
    setShow(false);
    setMapa(null);
    setMapaVista("general");
    setPreguntasOrales([]);
    setExamenIniciado(false);
    setPreguntaActual(0);
    setRespuestasOrales([]);
    setTranscripcionActual("");
    setInformeOral(null);
    setMostrarVideoIntro(false);
  }

  function iniciarGrabacion() {
    const SpeechRecognition =
      typeof window !== "undefined" &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRecognition) {
      setVozNoSoportada(true);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "es-CL";
    recognition.continuous = true;
    recognition.interimResults = true;

    textoFinalRef.current = "";
    setTranscripcionActual("");

    recognition.onresult = (event) => {
      let interim = "";
      for (let idx = event.resultIndex; idx < event.results.length; idx++) {
        const transcript = event.results[idx][0].transcript;
        if (event.results[idx].isFinal) {
          textoFinalRef.current += transcript + " ";
        } else {
          interim += transcript;
        }
      }
      setTranscripcionActual((textoFinalRef.current + interim).trim());
    };

    recognition.onerror = () => {
      setGrabando(false);
    };

    recognition.onend = () => {
      setGrabando(false);
    };

    recognitionRef.current = recognition;
    setGrabando(true);
    recognition.start();
  }

  function detenerYContinuar() {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
    setGrabando(false);

    const respuesta = transcripcionActual.trim();
    const nuevasRespuestas = [...respuestasOrales];
    nuevasRespuestas[preguntaActual] = respuesta;
    setRespuestasOrales(nuevasRespuestas);
    setTranscripcionActual("");

    if (preguntaActual + 1 >= preguntasOrales.length) {
      evaluarExamenOral(nuevasRespuestas);
    } else {
      setPreguntaActual((p) => p + 1);
    }
  }

  async function evaluarExamenOral(respuestasCompletas) {
    setEvaluandoOral(true);
    setError("");

    try {
      const res = await fetch("/api/evaluar-oral", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          materia,
          titulo,
          preguntas: preguntasOrales,
          respuestas: respuestasCompletas,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "No se pudo evaluar el examen oral.");
      }

      setInformeOral(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setEvaluandoOral(false);
    }
  }

  function repetirExamenOral() {
    setExamenIniciado(false);
    setPreguntaActual(0);
    setRespuestasOrales([]);
    setTranscripcionActual("");
    setInformeOral(null);
    setGrabando(false);
    setMostrarVideoIntro(false);
  }

  const itemsBiblioteca = saved.filter((item) =>
    vista === "flashcards"
      ? item.flashcards?.length > 0
      : vista === "quiz"
      ? item.recursos?.length > 0
      : vista === "mapas"
      ? !!item.mapa?.mapa_general?.nodos?.length
      : false
  );

  if (status === "loading") {
    return (
      <main className="wrap">
        <p className="muted">Cargando...</p>
      </main>
    );
  }

  if (status === "unauthenticated") {
    return (
      <main className="wrap">
        <div className="loginScreen">
          <h1>📚 Grado Master</h1>
          <p>
            Inicia sesión con tu cuenta de Google para guardar tu biblioteca
            de flashcards, quiz y exámenes orales, y verla desde cualquier
            dispositivo.
          </p>
          <button className="primary" onClick={() => signIn("google")}>
            Iniciar sesión con Google
          </button>
        </div>
      </main>
    );
  }

  return (
  <main className="wrap">

    {session && (
      <div className="userBar">
        {session.user?.image && (
          <img src={session.user.image} alt={session.user.name || "Usuario"} />
        )}
        <span>{session.user?.name}</span>
        <button onClick={() => signOut()}>Cerrar sesión</button>
      </div>
    )}

    <section className="hero">
      <div>

        <p className="eyebrow">Tu compañero de estudio</p>

        <h1>
          {vista === "flashcards"
            ? "📚 Grado Master | Flashcards"
            : vista === "quiz"
            ? "📝 Grado Master | Quiz"
            : vista === "mapas"
            ? "🗺️ Grado Master | Mapas Conceptuales"
            : "👨‍🏫 Grado Master | Profesor Exigente"}
        </h1>

        <p className="sub">
          {vista === "flashcards"
            ? "Memoriza el contenido de tus apuntes mediante flashcards."
            : vista === "quiz"
            ? "Evalúa tus conocimientos con preguntas de alternativa."
            : vista === "mapas"
            ? "Visualiza cómo se conectan los conceptos de tus apuntes."
            : "Simula un examen oral de grado con IA."}
        </p>

      </div>

      <div
        className={
          vista === "flashcards"
            ? "pill flashcards"
            : vista === "quiz"
            ? "pill pillQuiz"
            : vista === "mapas"
            ? "pill pillMapas"
            : "pill profesor"
        }
      >
        {vista === "flashcards"
          ? "📚 Flashcards"
          : vista === "quiz"
          ? "📝 Quiz"
          : vista === "mapas"
          ? "🗺️ Mapas Conceptuales"
          : "👨‍🏫 Profesor Exigente"}
      </div>

    </section>
    <div className="tabs">
  <button
  className={vista === "flashcards" ? "activeTab" : ""}
  onClick={() => setVista("flashcards")}
>
    📚 Flashcards
  </button>

  <button
  className={vista === "quiz" ? "activeTab" : ""}
  onClick={() => setVista("quiz")}
>
    📝 Quiz
  </button>

  <button
  className={vista === "mapas" ? "activeTab" : ""}
  onClick={() => setVista("mapas")}
>
    🗺️ Mapas Conceptuales
  </button>

  <button
  className={vista === "profesor" ? "activeTab" : ""}
  onClick={() => setVista("profesor")}
>
    👨‍🏫 Profesor Exigente
  </button>
</div>
      
 {vista === "profesor" && (
  <section className="profesorScreen">
    <div className="profesorHeader">
      <p className="eyebrow">Evaluación final</p>
      <h2>👨‍🏫 Profesor Exigente</h2>
      <p>
        Examen oral de grado
      </p>
    </div>

    <div className="profesorPanel">
      <h3>Bienvenido al examen oral</h3>

      <p>
        Se realizarán cinco preguntas sobre el documento seleccionado.
      </p>

      <p>
        El profesor no entregará retroalimentación durante el examen.
        La evaluación será realizada al finalizar las cinco preguntas.
      </p>

      <label>Materia</label>
      <select value={materia} onChange={(e) => setMateria(e.target.value)}>
        {materias.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>

      <label>Documento para el examen</label>

      <div className="uploadBox">
        <input
          type="file"
          accept=".pdf,.doc,.docx,.txt"
          onChange={cargarArchivo}
        />

        <p>
          {archivo
            ? `📄 ${archivo.name}`
            : "Sube el documento que utilizarás para rendir el examen oral."}
        </p>
      </div>

      {error && <p className="error">{error}</p>}

      <button
        className="primary"
        onClick={generar}
        disabled={loading}
      >
        {loading ? "Preparando examen..." : "Preparar examen oral"}
      </button>
    </div>
  </section>
)}

         {(vista === "flashcards" || vista === "quiz" || vista === "mapas") && (
  <div className="grid">
    <div className="card">
      <h3>
        {vista === "flashcards"
          ? "📚 Generar Flashcards"
          : vista === "quiz"
          ? "📝 Generar Quiz"
          : "🗺️ Generar Mapa Conceptual"}
      </h3>

      <label>Materia</label>
      <select value={materia} onChange={(e) => setMateria(e.target.value)}>
        {materias.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>

      <label>Título del documento</label>
      <input
        type="text"
        placeholder="Ej: Contrato - Compraventa"
        value={titulo}
        onChange={(e) => setTitulo(e.target.value)}
      />

      <label>
        {vista === "flashcards"
          ? "Documento para generar flashcards"
          : vista === "quiz"
          ? "Documento para generar el quiz"
          : "Documento para generar el mapa conceptual"}
      </label>

      <div className="uploadBox">
        <input
          type="file"
          accept=".pdf,.doc,.docx,.txt"
          onChange={cargarArchivo}
        />
        <p>{archivo ? `📄 ${archivo.name}` : "Ningún archivo seleccionado"}</p>
      </div>

      <button
        type="button"
        className="linkToggle"
        onClick={() => setMostrarTexto(!mostrarTexto)}
      >
        {mostrarTexto ? "▲" : "▼"} Pegar texto manualmente
      </button>

      {mostrarTexto && (
        <textarea
          placeholder="Pega aquí el contenido del documento si no quieres subir archivo..."
          value={apunte}
          onChange={(e) => setApunte(e.target.value)}
        />
      )}

      {error && <p className="error">{error}</p>}

      <div className="actions">
        <button
          className="primary"
          onClick={vista === "mapas" ? generarMapa : generar}
          disabled={loading}
        >
          {loading
            ? "Creando..."
            : vista === "flashcards"
            ? "🃏 Crear Flashcards"
            : vista === "quiz"
            ? "📝 Crear Quiz"
            : "🗺️ Crear Mapa Conceptual"}
        </button>
        <button className="secondary" onClick={limpiar}>
          Limpiar
        </button>
      </div>
    </div>

    <div className="card libraryCard">
      <h3>
        {vista === "flashcards"
          ? "📚 Biblioteca Flashcards"
          : vista === "quiz"
          ? "📝 Biblioteca Quiz"
          : "🗺️ Biblioteca Mapas"}
      </h3>

      {itemsBiblioteca.length === 0 ? (
        <p className="muted">Aún no tienes nada guardado aquí.</p>
      ) : (
        itemsBiblioteca.map((item) => (
          <div key={item.id} className="saved">
            <div
              style={{ cursor: "pointer" }}
              onClick={() => cargarGuardado(item)}
            >
              <b>{item.titulo}</b>
              <span>
                {vista === "flashcards"
                  ? `${item.flashcards?.length || 0} flashcards`
                  : vista === "quiz"
                  ? `${item.recursos?.length || 0} preguntas`
                  : `${item.mapa?.temas?.length || 0} temas`}
              </span>
            </div>

            <button
              className="secondary"
              style={{ marginTop: "10px" }}
              onClick={() => eliminarGuardado(item.id)}
            >
              🗑 Eliminar
            </button>
          </div>
        ))
      )}
    </div>
  </div>
)}
{vista === "mapas" && mapa && (
  <section className="card mapaCard">
    <h2>{mapa.titulo || titulo || "Mapa conceptual"}</h2>

    <div className="mapaChips">
      <button
        className={mapaVista === "general" ? "chip chipActive" : "chip"}
        onClick={() => setMapaVista("general")}
      >
        🗺️ Mapa general
      </button>

      {(mapa.temas || []).map((t, idx) => (
        <button
          key={idx}
          className={mapaVista === idx ? "chip chipActive" : "chip"}
          onClick={() => setMapaVista(idx)}
        >
          {t.titulo}
        </button>
      ))}
    </div>

    <div className="mapaToolbar">
      <button
        className="secondary"
        onClick={() => setZoomMapa((z) => Math.max(0.4, +(z - 0.2).toFixed(1)))}
      >
        −
      </button>
      <span>{Math.round(zoomMapa * 100)}%</span>
      <button
        className="secondary"
        onClick={() => setZoomMapa((z) => Math.min(2, +(z + 0.2).toFixed(1)))}
      >
        +
      </button>
      <button className="secondary" onClick={() => setZoomMapa(1)}>
        Restablecer
      </button>
    </div>

    <div className="mapaToolbar">
      <button
        className="primary descargaBtn"
        disabled={descargandoMapa}
        onClick={() => descargarMapasPdf("todos")}
      >
        ⬇️ Descargar PDF (todos los mapas)
      </button>
      <button
        className="secondary"
        disabled={descargandoMapa}
        onClick={() => descargarMapasPdf("actual")}
      >
        PDF de este mapa
      </button>
      <button
        className="secondary"
        disabled={descargandoMapa}
        onClick={descargarMapaPng}
      >
        Imagen PNG
      </button>
      {descargandoMapa && <span>Preparando descarga...</span>}
    </div>

    <MapaSVG
      nodos={
        mapaVista === "general"
          ? mapa.mapa_general?.nodos
          : mapa.temas?.[mapaVista]?.nodos
      }
      zoom={zoomMapa}
      esClicable={(n) =>
        mapaVista === "general" &&
        Number.isInteger(n.tema) &&
        !!mapa.temas?.[n.tema]
      }
      onNodoClick={abrirTemaDelMapa}
    />

    <p className="hint">
      {mapaVista === "general"
        ? "Haz clic en un tema con el botón + para abrir su mapa detallado."
        : "Estás viendo el mapa detallado de este tema. Vuelve con “Mapa general”."}
    </p>
  </section>
)}
  {vista === "flashcards" && flashcards.length > 0 && (
  <section className="card">

    <h2>Flashcard {flashIndex + 1} de {flashcards.length}</h2>

    <div
      className="flashcard"
      onClick={() => setMostrarReverso(!mostrarReverso)}
    >
      {!mostrarReverso ? (
        <>
          <h3>Frente</h3>
          <p>{flashcards[flashIndex].frente}</p>
        </>
      ) : (
        <>
          <h3>Reverso</h3>
          <p>{flashcards[flashIndex].reverso}</p>

          {flashcards[flashIndex].cita_textual && (
            <blockquote>
              {flashcards[flashIndex].cita_textual}
            </blockquote>
          )}
        </>
      )}
    </div>

    <div className="actions">
      <button
        className="secondary"
        disabled={flashIndex === 0}
        onClick={() => {
          setFlashIndex(flashIndex - 1);
          setMostrarReverso(false);
        }}
      >
        ← Anterior
      </button>

      <button
        className="secondary"
        disabled={flashIndex === flashcards.length - 1}
        onClick={() => {
          setFlashIndex(flashIndex + 1);
          setMostrarReverso(false);
        }}
      >
        Siguiente →
      </button>
    </div>

  </section>
)}
      {vista === "quiz" && recursos.length > 0 && (
        <section className="card quiz">
          {i < recursos.length ? (
            <>
              <div className="top">
                <span>
                  Pregunta {i + 1} de {recursos.length}
                </span>
                <span>
                  Puntaje: {score}/{recursos.length}
                </span>
              </div>

              <h2>{current.pregunta}</h2>

              <div className="options">
                {Object.entries(current.opciones || {}).map(([k, v]) => (
                  <button
                    key={k}
                    onClick={() => responder(k)}
                    className={
                      show
                        ? normal(k) === normal(current.respuesta_correcta)
                          ? "ok"
                          : normal(k) === normal(sel)
                          ? "bad"
                          : "dim"
                        : ""
                    }
                  >
                    <b>{k.toUpperCase()}.</b> {v}
                  </button>
                ))}
              </div>

              {show && (
                <div className="feedback">
                  <h3>
                    {normal(sel) === normal(current.respuesta_correcta)
                      ? "Correcta ✅"
                      : "Incorrecta"}
                  </h3>
                  <p>{current.explicacion}</p>
                  {current.cita_textual && (
                    <blockquote>{current.cita_textual}</blockquote>
                  )}
                  <button className="primary" onClick={siguiente}>
                    {i + 1 === recursos.length ? "Ver resultado" : "Siguiente"}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="final">
              <h2>Resultado final</h2>
              <p className="nota">
                {score}/{recursos.length}
              </p>
              <button
                className="primary"
                onClick={() => {
                  setI(0);
                  setRecursos((r) => r.map((x) => ({ ...x, _ok: false })));
                }}
              >
                Repetir quiz
              </button>
            </div>
          )}
        </section>
      )}
        {vista === "profesor" && (
  <section className="card">

    {preguntasOrales.length === 0 ? (
      <>
        <h2>👨‍🏫 Profesor Exigente</h2>
        <p className="muted">
          Sube un documento arriba y genera la simulación para comenzar el examen oral.
        </p>
      </>
    ) : informeOral ? (
      <div className="informeOral">
        <h2>👨‍🏫 Profesor Exigente</h2>
        <p className="nota">{Number(informeOral.nota).toFixed(1)}</p>
        <p>{informeOral.comentario_general}</p>

        {(informeOral.detalle || []).map((d, idx) => (
          <div key={idx} className="detalleOral">
            <h3>Pregunta {idx + 1}</h3>
            <p><b>{d.pregunta}</b></p>
            <p className="hint">Tu respuesta: {d.respuesta_alumno}</p>
            <p>{d.evaluacion}</p>
          </div>
        ))}

        <button className="primary" onClick={repetirExamenOral}>
          Repetir examen oral
        </button>
      </div>
    ) : mostrarVideoIntro ? (
      <div className="profesorVideoWrap">
        <video
          className="profesorVideo"
          src="/profesor-exigente.mp4"
          autoPlay
          playsInline
          onEnded={() => {
            setMostrarVideoIntro(false);
            setExamenIniciado(true);
          }}
        />
      </div>
    ) : !examenIniciado ? (
      <div className="profesorHero">
        <img
          src="/profesor-exigente.png"
          alt="Profesor Exigente"
          className="profesorHeroImg"
        />
        <div className="profesorHeroOverlay" />

        <div className="profesorHeroContent">
          <div className="profesorCrown">♛</div>
          <h2 className="profesorHeroTitle">
            PROFESOR
            <br />
            EXIGENTE
          </h2>
          <div className="profesorDivider" />

          <p className="profesorHeroLead">
            Aquí no hay lugar para respuestas improvisadas.
          </p>

          <div className="profesorDivider small" />

          <p className="profesorHeroBody">
            Piense. Fundamente.
            <br />
            Demuestre que merece aprobar.
          </p>

          <p className="profesorHeroAsk">¿Listo para comenzar?</p>

          <button
            className="profesorCTA"
            onClick={() => setMostrarVideoIntro(true)}
          >
            SÍ, PROFESOR
          </button>
        </div>

        <div className="profesorFooterRow">
          <div className="profesorBottomBar">
            <div className="profesorQuote">
              <span className="profesorQuoteIcon">🔊</span>
              <div>
                <b>PROFESOR EXIGENTE</b>
                <p>
                  "Hoy evaluaremos su conocimiento. Responda con claridad,
                  precisión y fundamento jurídico."
                </p>
              </div>
            </div>

            <div className="profesorRules">
              <b>REGLAS DEL JUEGO</b>
              <ul>
                <li>No acepto respuestas vagas.</li>
                <li>Fundamente cada afirmación.</li>
                <li>Si no sabe, dígalo.</li>
                <li>El error no se castiga, la ignorancia sí.</li>
              </ul>
            </div>
          </div>

          <div className="profesorBrand">
            <span className="profesorBrandCrest">G</span>
            <span>
              GRADO
              <br />
              MASTER
            </span>
          </div>
        </div>
      </div>
    ) : evaluandoOral ? (
      <p>Evaluando tu examen oral...</p>
    ) : (
      <>
        <h3>Pregunta {preguntaActual + 1} de 5</h3>

        <h2>{preguntasOrales[preguntaActual]?.pregunta}</h2>

        {vozNoSoportada ? (
          <>
            <p className="hint">
              Tu navegador no soporta reconocimiento de voz. Escribe tu respuesta manualmente.
            </p>
            <textarea
              value={transcripcionActual}
              onChange={(e) => setTranscripcionActual(e.target.value)}
              placeholder="Escribe aquí tu respuesta..."
            />
            <button className="primary" onClick={detenerYContinuar}>
              Registrar respuesta y continuar
            </button>
          </>
        ) : (
          <>
            {grabando && <p className="hint">🔴 Grabando... habla tu respuesta.</p>}

            {transcripcionActual && (
              <p className="hint">{transcripcionActual}</p>
            )}

            {!grabando ? (
              <button className="primary" onClick={iniciarGrabacion}>
                🎤 Iniciar respuesta
              </button>
            ) : (
              <button className="primary" onClick={detenerYContinuar}>
                ⏹ Terminar respuesta y continuar
              </button>
            )}
          </>
        )}
      </>
    )}
  </section>
)}
    </main>
  );
}
