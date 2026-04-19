(function () {
  const THREE_URL = "https://unpkg.com/three@0.164.1/build/three.min.js";
  let threeLoader;

  function loadThree() {
    if (window.THREE) {
      return Promise.resolve(window.THREE);
    }

    if (threeLoader) {
      return threeLoader;
    }

    threeLoader = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${THREE_URL}"]`);

      if (existing) {
        existing.addEventListener("load", () => resolve(window.THREE), { once: true });
        existing.addEventListener("error", () => reject(new Error("Three.js failed to load.")), {
          once: true,
        });
        return;
      }

      const script = document.createElement("script");
      script.src = THREE_URL;
      script.async = true;
      script.onload = () => resolve(window.THREE);
      script.onerror = () => reject(new Error("Three.js failed to load."));
      document.head.appendChild(script);
    });

    return threeLoader;
  }

  class SageFlameElement extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this.shadowRoot.innerHTML = `
        <style>
          :host {
            --cream: #f4efe4;
            --dark-sage: #566556;
            --mossy-sage: #72806a;
            --light-sage: #b8c4b1;
            --warm-sage: #8f9a84;
            --white: #ffffff;
            display: block;
            width: min(100%, 560px);
            aspect-ratio: 0.92;
            min-height: 420px;
            contain: layout paint style;
          }

          * {
            box-sizing: border-box;
          }

          .shell {
            position: relative;
            width: 100%;
            height: 100%;
            padding: 14px;
            border-radius: 34px;
            overflow: hidden;
            background:
              radial-gradient(circle at top, rgba(255, 255, 255, 0.74), transparent 32%),
              linear-gradient(180deg, rgba(255, 255, 255, 0.62), rgba(244, 239, 228, 0.28));
            border: 1px solid rgba(86, 101, 86, 0.18);
            box-shadow:
              0 22px 54px rgba(38, 50, 39, 0.14),
              inset 0 1px 0 rgba(255, 255, 255, 0.6);
          }

          .shell::before {
            content: "";
            position: absolute;
            inset: 8% 18%;
            border-radius: 50%;
            background: radial-gradient(circle, rgba(184, 196, 177, 0.42), transparent 58%);
            filter: blur(18px);
            pointer-events: none;
          }

          .scene {
            position: relative;
            width: 100%;
            height: 100%;
            border-radius: 24px;
            overflow: hidden;
            background:
              radial-gradient(circle at 50% 20%, rgba(255, 255, 255, 0.92), transparent 34%),
              radial-gradient(circle at 50% 76%, rgba(114, 128, 106, 0.34), transparent 28%),
              linear-gradient(180deg, rgba(255, 255, 255, 0.72), rgba(232, 236, 227, 0.94));
          }

          canvas {
            display: block;
            width: 100%;
            height: 100%;
          }

          .badge {
            position: absolute;
            left: 50%;
            bottom: 18px;
            transform: translateX(-50%);
            padding: 8px 12px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.72);
            border: 1px solid rgba(86, 101, 86, 0.14);
            color: rgba(38, 50, 39, 0.72);
            font: 600 12px/1.1 ui-sans-serif, system-ui, sans-serif;
            letter-spacing: 0.04em;
            backdrop-filter: blur(8px);
            pointer-events: none;
          }
        </style>
        <div class="shell">
          <div class="scene"></div>
          <div class="badge">Move the cursor</div>
        </div>
      `;

      this.sceneNode = this.shadowRoot.querySelector(".scene");
      this.resizeObserver = null;
      this.cleanup = null;
      this.booted = false;
    }

    connectedCallback() {
      if (this.booted) {
        return;
      }

      this.booted = true;
      loadThree()
        .then(() => this.mountScene())
        .catch((error) => {
          this.sceneNode.textContent = error.message;
          this.sceneNode.style.display = "grid";
          this.sceneNode.style.placeItems = "center";
          this.sceneNode.style.font = "600 14px/1.4 ui-sans-serif, system-ui, sans-serif";
          this.sceneNode.style.color = "rgba(38, 50, 39, 0.72)";
        });
    }

    disconnectedCallback() {
      if (typeof this.cleanup === "function") {
        this.cleanup();
      }
    }

    mountScene() {
      const THREE = window.THREE;
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
      camera.position.set(0, 1.12, 6.2);

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      if ("outputColorSpace" in renderer && THREE.SRGBColorSpace) {
        renderer.outputColorSpace = THREE.SRGBColorSpace;
      }

      this.sceneNode.appendChild(renderer.domElement);

      const clock = new THREE.Clock();
      const sharedUniforms = {
        uTime: { value: 0 },
        uPointer: { value: new THREE.Vector2(0, 0) },
      };

      const pointer = {
        current: new THREE.Vector2(),
        target: new THREE.Vector2(),
      };

      const root = new THREE.Group();
      scene.add(root);

      scene.add(new THREE.AmbientLight(0xf4efe4, 1.25));

      const keyLight = new THREE.PointLight(0xf4efe4, 18, 14, 2);
      keyLight.position.set(2.6, 4.2, 3.4);
      scene.add(keyLight);

      const rimLight = new THREE.PointLight(0x72806a, 22, 16, 2);
      rimLight.position.set(-3.2, 1.4, -3.5);
      scene.add(rimLight);

      const underLight = new THREE.PointLight(0xb8c4b1, 14, 10, 2);
      underLight.position.set(0, -1.2, 2.2);
      scene.add(underLight);

      const flameShell = new THREE.Group();
      flameShell.position.y = -0.1;
      root.add(flameShell);

      function makeGlowTexture(colorA, colorB) {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;

        const ctx = canvas.getContext("2d");
        const gradient = ctx.createRadialGradient(
          size * 0.5,
          size * 0.5,
          0,
          size * 0.5,
          size * 0.5,
          size * 0.5
        );

        gradient.addColorStop(0, colorA);
        gradient.addColorStop(0.4, colorB);
        gradient.addColorStop(1, "rgba(255,255,255,0)");

        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, size, size);

        return new THREE.CanvasTexture(canvas);
      }

      const floorGlow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: makeGlowTexture("rgba(184,196,177,0.9)", "rgba(114,128,106,0.4)"),
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      floorGlow.position.set(0, -1.65, 0);
      floorGlow.scale.set(4.6, 1.8, 1);
      root.add(floorGlow);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: makeGlowTexture("rgba(255,255,255,0.82)", "rgba(184,196,177,0.35)"),
          transparent: true,
          opacity: 0.7,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      halo.position.set(0, 0.6, -0.8);
      halo.scale.set(5.6, 5.6, 1);
      root.add(halo);

      const flameVertexShader = `
        uniform float uTime;
        uniform vec2 uPointer;
        uniform float uInner;

        varying vec3 vWorldPosition;
        varying vec3 vNormalDir;
        varying float vHeight;
        varying float vPulse;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float noise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);

          float n000 = hash(i + vec3(0.0, 0.0, 0.0));
          float n001 = hash(i + vec3(0.0, 0.0, 1.0));
          float n010 = hash(i + vec3(0.0, 1.0, 0.0));
          float n011 = hash(i + vec3(0.0, 1.0, 1.0));
          float n100 = hash(i + vec3(1.0, 0.0, 0.0));
          float n101 = hash(i + vec3(1.0, 0.0, 1.0));
          float n110 = hash(i + vec3(1.0, 1.0, 0.0));
          float n111 = hash(i + vec3(1.0, 1.0, 1.0));

          float nx00 = mix(n000, n100, f.x);
          float nx01 = mix(n001, n101, f.x);
          float nx10 = mix(n010, n110, f.x);
          float nx11 = mix(n011, n111, f.x);
          float nxy0 = mix(nx00, nx10, f.y);
          float nxy1 = mix(nx01, nx11, f.y);

          return mix(nxy0, nxy1, f.z);
        }

        float fbm(vec3 p) {
          float sum = 0.0;
          float amp = 0.5;

          for (int i = 0; i < 5; i++) {
            sum += amp * noise(p);
            p *= 2.02;
            amp *= 0.5;
          }

          return sum;
        }

        void main() {
          vec3 pos = position;
          float h = clamp((pos.y + 1.0) * 0.5, 0.0, 1.0);
          float t = uTime * mix(1.35, 1.95, uInner);
          float innerScale = mix(1.0, 0.72, uInner);

          float taper = mix(1.22, 0.12, pow(h, 1.08));
          pos.xz *= taper * innerScale;
          pos.y = (pos.y + 0.12) * mix(1.92, 1.62, uInner);

          float field = fbm(pos * (1.7 + uInner * 0.75) + vec3(0.0, t * 1.25, 0.0));
          float contour = (0.06 + 0.16 * h) * (0.6 + field);
          pos += normal * contour * mix(1.0, 0.72, uInner);

          pos.x += sin(t * 1.2 + pos.y * 2.6) * (0.18 * (1.0 - h));
          pos.z += cos(t * 1.05 + pos.y * 2.25) * (0.14 * (1.0 - h));

          float leanX = uPointer.x * (0.12 + h * 0.2);
          float leanZ = uPointer.y * (0.08 + h * 0.15);
          float twist = sin(t + pos.y * 1.65) * (0.3 + h * 0.22) + field * (0.35 + h * 0.22);

          mat2 rot = mat2(cos(twist), -sin(twist), sin(twist), cos(twist));
          pos.xz = rot * pos.xz;

          pos.x += leanX;
          pos.z += leanZ;
          pos.y += field * (0.15 + h * 0.08);

          vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
          vWorldPosition = worldPosition.xyz;
          vNormalDir = normalize(mat3(modelMatrix) * normal);
          vHeight = clamp((pos.y + 1.1) / 3.2, 0.0, 1.15);
          vPulse = field;

          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `;

      const flameFragmentShader = `
        uniform float uInner;
        uniform float uOpacity;

        varying vec3 vWorldPosition;
        varying vec3 vNormalDir;
        varying float vHeight;
        varying float vPulse;

        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPosition);
          float fresnel = pow(1.0 - max(dot(normalize(vNormalDir), viewDir), 0.0), 2.2);

          vec3 darkSage = vec3(0.337, 0.396, 0.337);
          vec3 mossy = vec3(0.447, 0.502, 0.416);
          vec3 warm = vec3(0.561, 0.604, 0.517);
          vec3 light = vec3(0.722, 0.769, 0.694);
          vec3 cream = vec3(0.957, 0.937, 0.894);

          vec3 outerBody = mix(darkSage, mossy, smoothstep(0.02, 0.52, vHeight));
          vec3 tippedGlow = mix(warm, cream, smoothstep(0.32, 1.02, vHeight + vPulse * 0.08));
          vec3 innerBody = mix(light, cream, smoothstep(0.12, 0.95, vHeight));

          vec3 color = mix(outerBody, tippedGlow, smoothstep(0.14, 0.9, vHeight));
          color = mix(color, innerBody, uInner * 0.68);
          color += fresnel * mix(light, cream, 0.45) * (0.36 + uInner * 0.22);

          float alpha = smoothstep(0.0, 0.16, vHeight);
          alpha *= 0.72 + fresnel * 0.4 + vPulse * 0.16;
          alpha *= mix(0.98, 0.84, uInner);
          alpha *= uOpacity;

          gl_FragColor = vec4(color, clamp(alpha, 0.0, 0.96));
        }
      `;

      const baseGeometry = new THREE.SphereGeometry(1, 96, 96);

      function createFlameMaterial(isInner) {
        return new THREE.ShaderMaterial({
          uniforms: {
            uTime: sharedUniforms.uTime,
            uPointer: sharedUniforms.uPointer,
            uInner: { value: isInner ? 1 : 0 },
            uOpacity: { value: isInner ? 0.78 : 0.95 },
          },
          vertexShader: flameVertexShader,
          fragmentShader: flameFragmentShader,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
      }

      const outerFlame = new THREE.Mesh(baseGeometry, createFlameMaterial(false));
      outerFlame.position.y = -0.06;
      flameShell.add(outerFlame);

      const innerFlame = new THREE.Mesh(baseGeometry, createFlameMaterial(true));
      innerFlame.position.y = 0.08;
      innerFlame.scale.setScalar(0.72);
      flameShell.add(innerFlame);

      const emberVertexShader = `
        uniform float uTime;
        uniform vec2 uPointer;

        attribute float aScale;
        attribute float aSeed;
        attribute float aRadius;
        attribute float aDrift;

        varying float vProgress;

        void main() {
          float progress = fract(uTime * (0.12 + aSeed * 0.22) + aSeed);
          float rise = -1.6 + progress * 4.8;
          float radius = aRadius * mix(1.0, 0.18, progress);
          float spiral = aSeed * 6.28318 + progress * (2.8 + aDrift * 2.0);

          vec3 pos = vec3(
            sin(spiral) * radius + uPointer.x * progress * 0.34,
            rise,
            cos(spiral) * radius + uPointer.y * progress * 0.28
          );

          pos.x += sin(uTime * 1.45 + aSeed * 7.0) * 0.05;
          pos.z += cos(uTime * 1.65 + aSeed * 6.0) * 0.05;

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = aScale * (34.0 / -mvPosition.z) * (0.55 + progress);
          vProgress = progress;
        }
      `;

      const emberFragmentShader = `
        varying float vProgress;

        void main() {
          vec2 centered = gl_PointCoord - 0.5;
          float falloff = smoothstep(0.6, 0.0, length(centered));
          float alpha = falloff * smoothstep(0.02, 0.18, vProgress) * smoothstep(1.0, 0.35, vProgress);

          vec3 warm = vec3(0.561, 0.604, 0.517);
          vec3 light = vec3(0.722, 0.769, 0.694);
          vec3 cream = vec3(0.957, 0.937, 0.894);
          vec3 color = mix(warm, light, smoothstep(0.12, 0.62, vProgress));
          color = mix(color, cream, smoothstep(0.45, 1.0, vProgress));

          gl_FragColor = vec4(color, alpha * 0.95);
        }
      `;

      const emberCount = 190;
      const emberGeometry = new THREE.BufferGeometry();
      const emberPositions = new Float32Array(emberCount * 3);
      const emberScale = new Float32Array(emberCount);
      const emberSeed = new Float32Array(emberCount);
      const emberRadius = new Float32Array(emberCount);
      const emberDrift = new Float32Array(emberCount);

      for (let i = 0; i < emberCount; i += 1) {
        emberPositions[i * 3] = 0;
        emberPositions[i * 3 + 1] = 0;
        emberPositions[i * 3 + 2] = 0;
        emberScale[i] = 0.7 + Math.random() * 1.9;
        emberSeed[i] = Math.random();
        emberRadius[i] = 0.2 + Math.random() * 0.7;
        emberDrift[i] = Math.random();
      }

      emberGeometry.setAttribute("position", new THREE.BufferAttribute(emberPositions, 3));
      emberGeometry.setAttribute("aScale", new THREE.BufferAttribute(emberScale, 1));
      emberGeometry.setAttribute("aSeed", new THREE.BufferAttribute(emberSeed, 1));
      emberGeometry.setAttribute("aRadius", new THREE.BufferAttribute(emberRadius, 1));
      emberGeometry.setAttribute("aDrift", new THREE.BufferAttribute(emberDrift, 1));

      const embers = new THREE.Points(
        emberGeometry,
        new THREE.ShaderMaterial({
          uniforms: {
            uTime: sharedUniforms.uTime,
            uPointer: sharedUniforms.uPointer,
          },
          vertexShader: emberVertexShader,
          fragmentShader: emberFragmentShader,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      embers.position.y = 0.02;
      root.add(embers);

      const pedestal = new THREE.Mesh(
        new THREE.TorusGeometry(0.76, 0.08, 28, 64),
        new THREE.MeshPhysicalMaterial({
          color: 0x8f9a84,
          roughness: 0.34,
          metalness: 0.14,
          transmission: 0.16,
          transparent: true,
          opacity: 0.74,
        })
      );
      pedestal.rotation.x = Math.PI * 0.5;
      pedestal.position.y = -1.33;
      root.add(pedestal);

      const resize = () => {
        const width = this.sceneNode.clientWidth;
        const height = this.sceneNode.clientHeight;

        if (!width || !height) {
          return;
        }

        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);
      };

      const onPointerMove = (event) => {
        const rect = this.sceneNode.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width;
        const y = (event.clientY - rect.top) / rect.height;

        pointer.target.x = (x - 0.5) * 1.8;
        pointer.target.y = (0.5 - y) * 1.5;
      };

      const onPointerLeave = () => {
        pointer.target.set(0, 0);
      };

      this.sceneNode.addEventListener("pointermove", onPointerMove);
      this.sceneNode.addEventListener("pointerleave", onPointerLeave);
      window.addEventListener("resize", resize);

      if ("ResizeObserver" in window) {
        this.resizeObserver = new ResizeObserver(resize);
        this.resizeObserver.observe(this.sceneNode);
      }

      resize();

      const animate = () => {
        const elapsed = clock.getElapsedTime();
        sharedUniforms.uTime.value = elapsed;

        pointer.current.lerp(pointer.target, 0.075);
        sharedUniforms.uPointer.value.copy(pointer.current);

        flameShell.rotation.y = THREE.MathUtils.lerp(
          flameShell.rotation.y,
          pointer.current.x * 0.48,
          0.06
        );
        flameShell.rotation.x = THREE.MathUtils.lerp(
          flameShell.rotation.x,
          -0.12 + pointer.current.y * 0.14,
          0.045
        );
        flameShell.position.x = THREE.MathUtils.lerp(
          flameShell.position.x,
          pointer.current.x * 0.1,
          0.05
        );

        halo.material.rotation += 0.0008;
        floorGlow.material.rotation -= 0.0005;
        pedestal.rotation.z = elapsed * 0.16;

        camera.position.x = THREE.MathUtils.lerp(camera.position.x, pointer.current.x * 0.34, 0.04);
        camera.position.y = THREE.MathUtils.lerp(camera.position.y, 1.12 + pointer.current.y * 0.14, 0.04);
        camera.lookAt(0, 0.55, 0);

        renderer.render(scene, camera);
      };

      renderer.setAnimationLoop(animate);

      this.cleanup = () => {
        renderer.setAnimationLoop(null);
        this.sceneNode.removeEventListener("pointermove", onPointerMove);
        this.sceneNode.removeEventListener("pointerleave", onPointerLeave);
        window.removeEventListener("resize", resize);

        if (this.resizeObserver) {
          this.resizeObserver.disconnect();
        }

        baseGeometry.dispose();
        emberGeometry.dispose();
        floorGlow.material.map.dispose();
        halo.material.map.dispose();
        floorGlow.material.dispose();
        halo.material.dispose();
        outerFlame.material.dispose();
        innerFlame.material.dispose();
        pedestal.geometry.dispose();
        pedestal.material.dispose();
        embers.material.dispose();
        renderer.dispose();

        if (renderer.domElement.parentNode === this.sceneNode) {
          this.sceneNode.removeChild(renderer.domElement);
        }
      };
    }
  }

  if (!customElements.get("sage-flame-element")) {
    customElements.define("sage-flame-element", SageFlameElement);
  }

  function maybeAutoMount() {
    if (document.querySelector("sage-flame-element")) {
      return;
    }

    const nonScriptChildren = Array.from(document.body.children).filter(
      (node) => node.tagName !== "SCRIPT"
    );

    if (nonScriptChildren.length > 0) {
      return;
    }

    document.body.style.margin = "0";
    document.body.style.minHeight = "100vh";
    document.body.style.display = "grid";
    document.body.style.placeItems = "center";
    document.body.style.padding = "24px";
    document.body.style.background =
      "radial-gradient(circle at top, rgba(184,196,177,0.55), transparent 34%), linear-gradient(145deg, #f7f3eb 0%, #eef1e8 46%, #e0e7db 100%)";

    const element = document.createElement("sage-flame-element");
    document.body.appendChild(element);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", maybeAutoMount, { once: true });
  } else {
    maybeAutoMount();
  }
})();
