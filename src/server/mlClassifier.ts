import fs from 'fs';
import path from 'path';
import * as ort from 'onnxruntime-node';
import {
  buildFeatureVector,
  CLASS_LABELS,
  predictFromArtifact,
  TokenizerArtifact,
  TOTAL_FEATURE_DIM,
  TrainedClassifierArtifact,
} from '../lib/mlFeatures';
import trainedArtifactJson from '../lib/trainedClassifierArtifact.json';
import type { ClassifierPrediction, ComplexityClass } from '../types/router';

const MODELS_DIR = path.join(process.cwd(), 'server', 'models');
const ONNX_PATH = path.join(MODELS_DIR, 'complexity-classifier.onnx');
const TOKENIZER_PATH = path.join(MODELS_DIR, 'tokenizer.json');
const EVAL_REPORT_PATH = path.join(MODELS_DIR, 'eval-report.json');

let sessionPromise: Promise<ort.InferenceSession | null> | null = null;
let cachedTokenizer: TokenizerArtifact | null = null;
let lastOnnxStatus: {
  loaded: boolean;
  error?: string;
  modelPath: string;
} = {
  loaded: false,
  modelPath: ONNX_PATH,
};

function loadTokenizer(): TokenizerArtifact {
  if (cachedTokenizer) return cachedTokenizer;
  try {
    if (fs.existsSync(TOKENIZER_PATH)) {
      cachedTokenizer = JSON.parse(fs.readFileSync(TOKENIZER_PATH, 'utf8')) as TokenizerArtifact;
      return cachedTokenizer;
    }
  } catch (err) {
    console.warn('[mlClassifier] Failed reading tokenizer.json, using bundled artifact tokenizer:', err);
  }
  cachedTokenizer = (trainedArtifactJson as TrainedClassifierArtifact).tokenizer;
  return cachedTokenizer;
}

export async function getOnnxSession(): Promise<ort.InferenceSession | null> {
  if (sessionPromise) return sessionPromise;

  sessionPromise = (async () => {
    try {
      if (!fs.existsSync(ONNX_PATH)) {
        lastOnnxStatus = {
          loaded: false,
          error: 'ONNX model file not found at server/models/complexity-classifier.onnx',
          modelPath: ONNX_PATH,
        };
        return null;
      }
      const session = await ort.InferenceSession.create(ONNX_PATH);
      lastOnnxStatus = { loaded: true, modelPath: ONNX_PATH };
      return session;
    } catch (err: any) {
      lastOnnxStatus = {
        loaded: false,
        error: err?.message || 'Failed to initialize ONNX Runtime session',
        modelPath: ONNX_PATH,
      };
      return null;
    }
  })();

  return sessionPromise;
}

export async function predictComplexityWithOnnx(
  prompt: string,
  thresholds: { localThreshold: number; cloudLiteThreshold: number }
): Promise<ClassifierPrediction> {
  const tokenizer = loadTokenizer();
  const session = await getOnnxSession();

  if (!session) {
    return predictFromArtifact(
      prompt,
      trainedArtifactJson as TrainedClassifierArtifact,
      thresholds,
      'calibrated_weights'
    );
  }

  try {
    const { vector, summary } = buildFeatureVector(prompt, tokenizer);
    const tensor = new ort.Tensor('float32', vector, [1, TOTAL_FEATURE_DIM]);
    const outputs = await session.run({ input: tensor });
    const probsRaw = outputs.probabilities.data as Float32Array;

    const probabilities: [number, number, number, number] = [
      Number((probsRaw[0] ?? 0).toFixed(4)),
      Number((probsRaw[1] ?? 0).toFixed(4)),
      Number((probsRaw[2] ?? 0).toFixed(4)),
      Number((probsRaw[3] ?? 0).toFixed(4)),
    ];

    let predictedClass: ComplexityClass = 0;
    let bestProb = -1;
    for (let k = 0; k < 4; k++) {
      if (probabilities[k] > bestProb) {
        bestProb = probabilities[k];
        predictedClass = k as ComplexityClass;
      }
    }

    return {
      predictedClass,
      classLabel: CLASS_LABELS[predictedClass],
      probabilities,
      confidence: Number(bestProb.toFixed(4)),
      modelSource: 'onnx_mlp',
      features: summary,
      thresholdsUsed: thresholds,
    };
  } catch (err) {
    console.warn('[mlClassifier] ONNX inference fallback to calibrated TS weights:', err);
    return predictFromArtifact(
      prompt,
      trainedArtifactJson as TrainedClassifierArtifact,
      thresholds,
      'calibrated_weights'
    );
  }
}

export function getClassifierEvaluationReport() {
  let evalReport: Record<string, unknown> | null = null;
  try {
    if (fs.existsSync(EVAL_REPORT_PATH)) {
      evalReport = JSON.parse(fs.readFileSync(EVAL_REPORT_PATH, 'utf8'));
    }
  } catch {
    evalReport = null;
  }

  return {
    onnxRuntime: lastOnnxStatus,
    modelExists: fs.existsSync(ONNX_PATH),
    tokenizerExists: fs.existsSync(TOKENIZER_PATH),
    evalReport,
  };
}
