# Attribution

[Browser library and font license texts](apps/web/public/licenses.txt) ship in the web build at /licenses.txt. The exact resolved dependency tree is in [package-lock.json](package-lock.json).

- Fraunces 5.3.2, Instrument Sans 5.3.1 and IBM Plex Mono 5.3.2 are self-hosted Latin WOFF2 subsets distributed by Fontsource under SIL OFL 1.1.
- Lucide React supplies interface icons under the ISC and accompanying Feather MIT terms. The blanket mark is an authored SVG. [Blender geometry, twill textures](docs/atlas-assets.md), shaders, thread geometry and Web Audio tones are original. The WebP fallbacks are views of this scene. No external map data, imagery or partner logos are used.
- Three.js 0.187.0 and React Three Fiber 9.8.2 are distributed under MIT. The [browser notices](apps/web/public/licenses.txt) include their copyright notices and supporting packages.
- GSAP 3.15.1 and @gsap/react 2.1.2 use the [GSAP standard license](https://gsap.com/standard-license). The separate [GSAP skills](https://github.com/greensock/gsap-skills) were consulted for lifecycle and timeline guidance. They are development references and are absent from the shipped application.
- React, React DOM, Scheduler, TanStack Query, Tailwind CSS, idb, Zod, oidc-client-ts and jwt-decode provide the client runtime. See the browser notices for their terms.
- The server uses the AWS SDK for JavaScript v3 under Apache 2.0 and Zod. Development and verification use Node.js, npm, TypeScript, Vite, tsx, esbuild, Prettier, Vitest, Playwright, axe-core, AWS SAM CLI and DynamoDB Local. DynamoDB Local downloads separately from AWS and includes its own license and third-party notices.
- The optional local recording uses FFmpeg with H.264 encoding. The Windows verification machine used an imageio-ffmpeg binary and the installed Arial font for captions. No FFmpeg binary or system font is redistributed here.

The Winter Hacks demo uses [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) weights under Apache 2.0, the af_heart synthetic voice and [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) under MIT. FFmpeg encoded the video and audio. Pillow and fontTools rendered captions and source excerpts in the project fonts. The score uses locally synthesized notes. No voice model or recording tool binaries are bundled. OpenAI image generation assisted the working-cloth textile artwork. See [AI assistance](AI_USE.md).

The project follows the supplied Winter Hacks brief. Goonj's [winter campaign](https://goonj.org/odha-do-zindagi/) and [operations FAQ](https://goonj.org/faq/) provide background. [Sahana Eden](https://sahanafoundation.org/products/eden/) and [Food Rescue US](https://support.foodrescue.us/hc/en-us/articles/10206448237075-Claim-or-Adopt-a-Rescue-on-Mobile) are prior work in relief logistics and volunteer dispatch. No endorsement, partnership or real deployment with these organizations is implied.
