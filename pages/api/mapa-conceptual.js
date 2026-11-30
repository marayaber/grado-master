import formidable from "formidable";
import fs from "fs/promises";
import pdf from "pdf-parse";
import mammoth from "mammoth";

export const config = {
  api: { bodyParser: false },
  maxDuration: 120,
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método no permitido" });
  }

  try {
    const { fields, files } = await parseForm(req);

    const materia = fields.materia?.[0] || "Derecho Civil";
    const titulo = fields.titulo?.[0] || "";
    let apunte = fields.apunte?.[0] || "";

    const file = files.archivo?.[0];

    if (file) {
      apunte = await extraerTexto(file);
    }

    if (!apunte || apunte.trim().length < 200) {
      return res.status(400).json({
        error: "El documento debe tener al menos 200 caracteres de texto legible.",
      });
    }

    const apiKey = process.env.GOOGLE_GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(200).json({ mapa: demo(apunte, titulo) });
    }

    const { GoogleGenerativeAI } = await import("@google/generative-ai");
    const genAI = new GoogleGenerativeAI(apiKey);

    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
        thinkingConfig: { thinkingBudget: 0 },
      },
    });

    const prompt = `
Eres un experto en elaborar mapas conceptuales para estudiar Derecho.

Trabaja EXCLUSIVAMENTE con el documento proporcionado.
No inventes información, conceptos, artículos ni relaciones que no estén en el texto.
No uses conocimiento externo.

Debes entregar:

1) "mapa_general": una vista panorámica de TODO el documento.
   - Una sola raíz: el concepto central del documento.
   - Entre 4 y 6 temas principales como hijos directos de la raíz.
   - Opcionalmente, 1 o 2 subconceptos clave bajo cada tema principal.
   - Máximo 25 nodos en total.

2) "temas": un mapa detallado por CADA tema principal del mapa general,
   en el mismo orden.
   - La raíz de cada mapa detallado es ese tema.
   - Hasta 3 niveles de profundidad bajo la raíz, entre 8 y 20 nodos.
   - Cubre todo lo que el documento dice sobre ese tema: definiciones,
     requisitos, clasificaciones, diferencias, efectos, excepciones,
     principios y artículos mencionados.

Formato de cada nodo:
{ "id": "n1", "texto": "", "padre": null, "relacion": "", "tema": null }

Reglas de los nodos:
- "texto": concepto breve, máximo 12 palabras. No escribas frases largas.
- "padre": id del nodo padre. La raíz tiene "padre": null. Todo otro nodo
  debe tener un padre que exista en el mismo mapa.
- "relacion": frase muy corta (máximo 4 palabras, en minúscula) que une al
  padre con este nodo, por ejemplo "se clasifica en", "requiere",
  "produce", "se extingue por", "como". La raíz lleva "relacion": "".
- "id": único dentro de cada mapa. Exactamente un nodo raíz por mapa.
- En "mapa_general", cada tema principal (hijo directo de la raíz) debe
  llevar "tema": número de su posición (empezando en 0) dentro de "temas".
  Todos los demás nodos llevan "tema": null.

Devuelve únicamente JSON válido con este formato:

{
  "titulo": "",
  "mapa_general": { "nodos": [] },
  "temas": [
    { "titulo": "", "nodos": [] }
  ]
}

Materia:
${materia}

Título:
${titulo}

Documento:

${apunte.slice(0, 80000)}
`;

    const result = await model.generateContent(prompt);

    let data;
    try {
      data = JSON.parse(result.response.text());
    } catch (e) {
      throw new Error(
        "Gemini devolvió una respuesta incompleta. Intenta de nuevo."
      );
    }

    const mapa = normalizarMapa(data, titulo);

    if (!mapa.mapa_general.nodos.length) {
      throw new Error("Gemini no devolvió un mapa conceptual válido.");
    }

    return res.status(200).json({ mapa });
  } catch (e) {
    return res.status(500).json({
      error: e.message || "Error generando el mapa conceptual",
    });
  }
}

function normalizarNodos(nodos) {
  const lista = (Array.isArray(nodos) ? nodos : [])
    .filter((n) => n && n.id && n.texto)
    .map((n) => ({
      id: String(n.id),
      texto: String(n.texto).trim(),
      padre: n.padre ? String(n.padre) : null,
      relacion: n.relacion ? String(n.relacion).trim() : "",
      tema: Number.isInteger(n.tema) ? n.tema : null,
    }));

  const ids = new Set(lista.map((n) => n.id));
  const raiz = lista.find((n) => !n.padre || !ids.has(n.padre)) || lista[0];

  return lista.map((n) => {
    if (raiz && n.id === raiz.id) return { ...n, padre: null, relacion: "" };
    if (!n.padre || !ids.has(n.padre) || n.padre === n.id) {
      return { ...n, padre: raiz ? raiz.id : null };
    }
    return n;
  });
}

function normalizarMapa(data, tituloFallback) {
  const temasOriginales = Array.isArray(data?.temas) ? data.temas : [];
  const nuevoIndice = new Map();
  const temas = [];

  temasOriginales.forEach((t, i) => {
    const nodos = normalizarNodos(t?.nodos);
    if (nodos.length > 0) {
      nuevoIndice.set(i, temas.length);
      temas.push({
        titulo: String(t?.titulo || "Tema").trim(),
        nodos,
      });
    }
  });

  const generales = normalizarNodos(data?.mapa_general?.nodos).map((n) => ({
    ...n,
    tema: nuevoIndice.has(n.tema) ? nuevoIndice.get(n.tema) : null,
  }));

  return {
    titulo: String(data?.titulo || tituloFallback || "Mapa conceptual").trim(),
    mapa_general: { nodos: generales },
    temas,
  };
}

function parseForm(req) {
  const form = formidable({
    multiples: false,
    keepExtensions: true,
  });

  return new Promise((resolve, reject) => {
    form.parse(req, (err, fields, files) => {
      if (err) reject(err);
      else resolve({ fields, files });
    });
  });
}

async function extraerTexto(file) {
  const buffer = await fs.readFile(file.filepath);
  const name = file.originalFilename?.toLowerCase() || "";
  const type = file.mimetype || "";

  if (type === "application/pdf" || name.endsWith(".pdf")) {
    const data = await pdf(buffer);
    return data.text;
  }

  if (
    type ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    name.endsWith(".docx")
  ) {
    const data = await mammoth.extractRawText({ buffer });
    return data.value;
  }

  if (type === "text/plain" || name.endsWith(".txt")) {
    return buffer.toString("utf-8");
  }

  throw new Error("Formato no soportado. Usa PDF, DOCX o TXT.");
}

function demo(apunte, titulo) {
  const clean = apunte.replace(/\s+/g, " ").trim();
  const frases = clean.match(/[^.!?]+[.!?]+/g)?.slice(0, 5) || [
    clean.slice(0, 120),
  ];

  const nodos = [
    { id: "n0", texto: titulo || "Documento", padre: null, relacion: "", tema: null },
    ...frases.map((f, i) => ({
      id: "n" + (i + 1),
      texto: f.trim().slice(0, 70),
      padre: "n0",
      relacion: "incluye",
      tema: null,
    })),
  ];

  return {
    titulo: titulo || "Mapa conceptual (demo)",
    mapa_general: { nodos },
    temas: [],
  };
}
