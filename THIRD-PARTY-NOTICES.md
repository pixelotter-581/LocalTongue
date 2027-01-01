# Third-party software and models

LocalTongue itself is free software under the [GPL-3.0-or-later](LICENSE). It is built on the work of others:

| What | Used for | Licence | Shipped with the release |
|---|---|---|---|
| [Electron](https://github.com/electron/electron) 45 (with [Chromium](https://www.chromium.org/) and [Node.js](https://nodejs.org/)) | windows, screen and sound capture | MIT; Chromium's components in `LICENSES.chromium.html` | yes, unchanged |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) | runs the translation and speech models | MIT | yes, unchanged |
| [LLVM OpenMP runtime](https://openmp.llvm.org/) | part of llama.cpp's Windows build | Apache-2.0 with LLVM exceptions, [text](licenses/LLVM-OpenMP.txt) | yes, unchanged |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | runs text recognition and speech detection | MIT | yes, unchanged |
| [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) models: PP-OCRv6 small, PP-OCRv5 Korean and Cyrillic | reads text on the screen | Apache-2.0, [text](licenses/Apache-2.0.txt) | yes, unchanged |
| [Silero VAD](https://github.com/snakers4/silero-vad) 6 | notices when somebody speaks | MIT | yes, unchanged |
| [Ren'Py](https://www.renpy.org/) | wording of common menu entries in twelve languages (part of `src/shared/menu.js`) | MIT | as text |
| [Tencent Hy-MT3 1.8B](https://huggingface.co/tencent/Hy-MT3-1.8B) | translates | Apache-2.0 | no, the program downloads it from the publisher |
| The same model's conversation template (`src/main/hy-mt3.jinja`) | puts a conversation into the form the model knows | Apache-2.0, [text](licenses/Apache-2.0.txt) | as text, changed: without the sign at the end when no answer follows |
| [Cohere Transcribe 2 Nano](https://huggingface.co/ggml-org/cohere-transcribe-2.0-nano-GGUF) | writes down spoken lines | Apache-2.0 | no, the program downloads it when voices are first switched on |

## MIT licence

The following notice applies to each of the MIT-licensed parts above, with these copyright lines:

- Electron: Copyright (c) Electron contributors; Copyright (c) 2013-2020 GitHub Inc.
- llama.cpp: Copyright (c) 2023-2026 The ggml authors
- ONNX Runtime: Copyright (c) Microsoft Corporation
- Silero VAD: Copyright (c) 2020-present Silero Team
- Ren'Py: Copyright 2004-2026 Tom Rothamel

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
