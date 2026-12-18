/**
 * Pure TypeScript ONNX binary serializer (IR v7, opset 13).
 * Generates a valid ONNX computation graph for a 2-layer MLP classifier:
 *   input (1 x D float32) -> Gemm(W1, B1) -> Relu -> Gemm(W2, B2) -> Softmax -> probs (1 x C float32)
 */

const WIRE_VARINT = 0;
const WIRE_LEN = 2;
const WIRE_FIXED32 = 5;

class ProtoWriter {
  private chunks: Uint8Array[] = [];

  private pushByte(b: number) {
    this.chunks.push(new Uint8Array([b & 0xff]));
  }

  private pushBytes(bytes: Uint8Array) {
    this.chunks.push(bytes);
  }

  writeVarint(val: number) {
    let v = val >>> 0;
    while (v >= 0x80) {
      this.pushByte((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    this.pushByte(v);
  }

  writeVarint64(val: number) {
    let v = BigInt(val);
    while (v >= 0x80n) {
      this.pushByte(Number(v & 0x7fn) | 0x80);
      v >>= 7n;
    }
    this.pushByte(Number(v));
  }

  writeTag(fieldNumber: number, wireType: number) {
    this.writeVarint((fieldNumber << 3) | wireType);
  }

  writeInt32(fieldNumber: number, val: number) {
    this.writeTag(fieldNumber, WIRE_VARINT);
    this.writeVarint(val);
  }

  writeInt64(fieldNumber: number, val: number) {
    this.writeTag(fieldNumber, WIRE_VARINT);
    this.writeVarint64(val);
  }

  writeFloat(fieldNumber: number, val: number) {
    this.writeTag(fieldNumber, WIRE_FIXED32);
    const buf = new ArrayBuffer(4);
    new DataView(buf).setFloat32(0, val, true);
    this.pushBytes(new Uint8Array(buf));
  }

  writeString(fieldNumber: number, str: string) {
    const encoded = new TextEncoder().encode(str);
    this.writeTag(fieldNumber, WIRE_LEN);
    this.writeVarint(encoded.length);
    this.pushBytes(encoded);
  }

  writeRawBytes(fieldNumber: number, bytes: Uint8Array) {
    this.writeTag(fieldNumber, WIRE_LEN);
    this.writeVarint(bytes.length);
    this.pushBytes(bytes);
  }

  writeMessage(fieldNumber: number, build: (w: ProtoWriter) => void) {
    const inner = new ProtoWriter();
    build(inner);
    const bytes = inner.toUint8Array();
    this.writeTag(fieldNumber, WIRE_LEN);
    this.writeVarint(bytes.length);
    this.pushBytes(bytes);
  }

  toUint8Array(): Uint8Array {
    const total = this.chunks.reduce((sum, c) => sum + c.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of this.chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }
}

function encodeFloatTensor(name: string, dims: number[], values: Float32Array): Uint8Array {
  const w = new ProtoWriter();
  for (const d of dims) {
    w.writeInt64(1, d); // dims
  }
  w.writeInt32(2, 1); // data_type = FLOAT (1)
  w.writeString(8, name); // name
  // raw_data (field 9) in little-endian float32
  const raw = new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
  w.writeRawBytes(9, raw);
  return w.toUint8Array();
}

function encodeValueInfoFloat(name: string, dims: (number | null)[]): Uint8Array {
  const w = new ProtoWriter();
  w.writeString(1, name); // name
  w.writeMessage(2, (typeProto) => {
    typeProto.writeMessage(1, (tensorType) => {
      tensorType.writeInt32(1, 1); // elem_type = FLOAT (1)
      tensorType.writeMessage(2, (shape) => {
        for (const d of dims) {
          shape.writeMessage(1, (dim) => {
            if (d === null) {
              dim.writeString(2, 'batch'); // dim_param
            } else {
              dim.writeInt64(1, d); // dim_value
            }
          });
        }
      });
    });
  });
  return w.toUint8Array();
}

function encodeNode(
  opType: string,
  inputs: string[],
  outputs: string[],
  name: string,
  attrs: Array<{ name: string; type: 'INT' | 'FLOAT'; value: number }> = []
): Uint8Array {
  const w = new ProtoWriter();
  for (const inp of inputs) w.writeString(1, inp);
  for (const out of outputs) w.writeString(2, out);
  w.writeString(3, name);
  w.writeString(4, opType);
  for (const attr of attrs) {
    w.writeMessage(5, (a) => {
      a.writeString(1, attr.name);
      if (attr.type === 'INT') {
        a.writeInt64(3, attr.value); // AttributeProto.i = field 3
        a.writeInt32(20, 2); // AttributeType.INT = 2
      } else {
        a.writeFloat(2, attr.value); // AttributeProto.f = field 2
        a.writeInt32(20, 1); // AttributeType.FLOAT = 1
      }
    });
  }
  return w.toUint8Array();
}

export interface OnnxMlpWeights {
  inputDim: number;
  hiddenDim: number;
  numClasses: number;
  w1: number[]; // shape [inputDim, hiddenDim] row-major
  b1: number[]; // shape [hiddenDim]
  w2: number[]; // shape [hiddenDim, numClasses] row-major
  b2: number[]; // shape [numClasses]
}

export function serializeMlpToOnnx(weights: OnnxMlpWeights): Uint8Array {
  const { inputDim, hiddenDim, numClasses, w1, b1, w2, b2 } = weights;

  const graph = new ProtoWriter();
  graph.writeString(2, 'nexusroute_complexity_mlp'); // name

  // Nodes
  graph.writeRawBytes(
    1,
    encodeNode('Gemm', ['input', 'W1', 'B1'], ['h1_linear'], 'gemm_hidden', [
      { name: 'transB', type: 'INT', value: 0 },
    ])
  );
  graph.writeRawBytes(1, encodeNode('Relu', ['h1_linear'], ['h1_relu'], 'relu_hidden'));
  graph.writeRawBytes(
    1,
    encodeNode('Gemm', ['h1_relu', 'W2', 'B2'], ['logits'], 'gemm_out', [
      { name: 'transB', type: 'INT', value: 0 },
    ])
  );
  graph.writeRawBytes(
    1,
    encodeNode('Softmax', ['logits'], ['probabilities'], 'softmax_out', [
      { name: 'axis', type: 'INT', value: 1 },
    ])
  );

  // Initializers
  graph.writeRawBytes(5, encodeFloatTensor('W1', [inputDim, hiddenDim], new Float32Array(w1)));
  graph.writeRawBytes(5, encodeFloatTensor('B1', [hiddenDim], new Float32Array(b1)));
  graph.writeRawBytes(5, encodeFloatTensor('W2', [hiddenDim, numClasses], new Float32Array(w2)));
  graph.writeRawBytes(5, encodeFloatTensor('B2', [numClasses], new Float32Array(b2)));

  // Graph input & output
  graph.writeRawBytes(11, encodeValueInfoFloat('input', [null, inputDim]));
  graph.writeRawBytes(12, encodeValueInfoFloat('probabilities', [null, numClasses]));

  const model = new ProtoWriter();
  model.writeInt64(1, 7); // ir_version = 7
  model.writeMessage(8, (opset) => {
    opset.writeString(1, ''); // default AI.ONNX domain
    opset.writeInt64(2, 13); // opset version 13
  });
  model.writeString(2, 'NexusRoute-TS-ML-Exporter'); // producer_name
  model.writeString(3, '1.0.0'); // producer_version
  model.writeString(4, 'ai.nexusroute.classifier'); // domain
  model.writeInt64(5, 1); // model_version
  model.writeRawBytes(7, graph.toUint8Array());

  return model.toUint8Array();
}
