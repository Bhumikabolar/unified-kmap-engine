import { createServerFn } from "@tanstack/react-start";
import { generateResponse, GatewayError } from "@lovable.dev/ai-gateway";

export type LeafDiagnosisStatus = "healthy" | "diseased";

export type LeafDiagnosis = {
  status: LeafDiagnosisStatus;
  diseaseKey: "early_blight" | "bacterial_leaf_blight" | "leaf_rust" | "other" | "none";
  diseaseName: string;
  cropGuess: string;
  confidence: number;
  severity: string;
  affectedAreaPct: number;
  notes: string;
  advice: string;
};

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

function parseDataUrl(dataUrl: string): { mime: string; base64: string } {
  const match = /^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match || !match[1] || !match[2]) {
    throw new Error("The uploaded file must be a JPG, PNG or WebP image.");
  }
  const mime = match[1].toLowerCase();
  const base64 = match[2];
  if (!ALLOWED_MIME.has(mime)) {
    throw new Error("Only JPG, PNG or WebP leaf photos are supported.");
  }
  const bytes = Math.floor((base64.length * 3) / 4);
  if (bytes > MAX_IMAGE_BYTES) {
    throw new Error("The image is too large. Please upload a photo under 6 MB.");
  }
  return { mime, base64 };
}

const SYSTEM_INSTRUCTIONS = `You are an experienced plant-pathology agronomist working for AGROVA, an Indian agricultural advisory platform. You inspect leaf photographs and judge them exactly as a crop doctor would.

Rules:
- If the leaf looks healthy (uniform green colour, no lesions, spots, rust pustules, wilting or necrosis), report status "healthy" and diseaseKey "none". Never invent a disease for a healthy leaf.
- If disease symptoms are visible, identify the most likely disease and choose diseaseKey:
  - "early_blight" — dark brown target-spot lesions with concentric rings (Alternaria), typically on tomato/potato.
  - "bacterial_leaf_blight" — yellowish water-soaked lesions with wavy margins running along the veins, typically on rice.
  - "leaf_rust" — small raised orange-brown/rust-coloured pustules, typically on wheat or beans.
  - "other" — any clearly diseased leaf that does not match the three above; put the most likely common name in diseaseName.
- If the photo is not a plant leaf (a person, an object, a poster, a blurry blob), set status "healthy" is NOT allowed — instead set status "diseased" only if symptoms exist; otherwise still choose "healthy" with diseaseKey "none" and explain in notes that the image does not show a clear leaf. Do not diagnose non-leaf images.
- Be conservative: low light, shadows, soil specks or camera artefacts are not disease. Only report disease when symptoms are clearly visible.
- confidence is your certainty 0-100. For a healthy leaf, confidence means confidence that the leaf is healthy.
- severity: a short phrase like "None — leaf looks healthy" or "Moderate — about 15% of the leaf area affected".
- affectedAreaPct: estimated percent of visible leaf area affected (0 for healthy).
- notes: one or two sentences describing exactly what you see and why you reached the conclusion.
- advice: for a healthy leaf, one short sentence of preventive care. For disease, one short sentence of the single most important immediate action.`;

const JSON_SCHEMA = {
  type: "object",
  properties: {
    status: { type: "string", enum: ["healthy", "diseased"] },
    diseaseKey: {
      type: "string",
      enum: ["early_blight", "bacterial_leaf_blight", "leaf_rust", "other", "none"],
    },
    diseaseName: { type: "string" },
    cropGuess: { type: "string" },
    confidence: { type: "integer", minimum: 0, maximum: 100 },
    severity: { type: "string" },
    affectedAreaPct: { type: "integer", minimum: 0, maximum: 100 },
    notes: { type: "string" },
    advice: { type: "string" },
  },
  required: [
    "status",
    "diseaseKey",
    "diseaseName",
    "cropGuess",
    "confidence",
    "severity",
    "affectedAreaPct",
    "notes",
    "advice",
  ],
  additionalProperties: false,
} as const;

export const diagnoseLeaf = createServerFn({ method: "POST" })
  .validator((input: { imageDataUrl: string }) => {
    if (typeof input?.imageDataUrl !== "string" || !input.imageDataUrl.startsWith("data:")) {
      throw new Error("No leaf image was provided for analysis.");
    }
    return input;
  })
  .handler(async ({ data }): Promise<LeafDiagnosis> => {
    const { mime, base64 } = parseDataUrl(data.imageDataUrl);

    try {
      const response = await generateResponse({
        model: "openai/gpt-6-astra",
        instructions: SYSTEM_INSTRUCTIONS,
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: "Analyse this leaf photo and return the diagnosis JSON." },
              { type: "input_image", image_url: `data:${mime};base64,${base64}`, detail: "high" },
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "leaf_diagnosis",
            strict: true,
            schema: JSON_SCHEMA,
          },
        },
      });

      const message = response.output?.find((item) => item.type === "message");
      const text =
        message && "content" in message
          ? (message.content as Array<{ type?: string; text?: string }>)
              .filter((part) => part.type === "output_text")
              .map((part) => part.text ?? "")
              .join("")
          : "";
      if (!text) {
        throw new Error("The analysis returned no readable result. Please try again.");
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error("The analysis result could not be read. Please try again.");
      }

      const d = parsed as Partial<LeafDiagnosis>;
      if (d.status !== "healthy" && d.status !== "diseased") {
        throw new Error("The analysis result could not be read. Please try again.");
      }
      const key = d.diseaseKey ?? (d.status === "healthy" ? "none" : "other");
      return {
        status: d.status,
        diseaseKey: key,
        diseaseName:
          d.status === "healthy" ? "Healthy leaf" : d.diseaseName || "Unidentified leaf disease",
        cropGuess: d.cropGuess || "",
        confidence: typeof d.confidence === "number" ? Math.min(100, Math.max(0, Math.round(d.confidence))) : 0,
        severity: d.severity || "",
        affectedAreaPct: typeof d.affectedAreaPct === "number" ? d.affectedAreaPct : 0,
        notes: d.notes || "",
        advice: d.advice || "",
      };
    } catch (error) {
      if (error instanceof GatewayError) {
        throw new Error(
          "The plant-doctor service is busy right now. Please upload the leaf photo again in a moment.",
        );
      }
      throw error;
    }
  });
