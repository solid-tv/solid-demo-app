// Patch Object.getOwnPropertyNames to prevent strict mode errors in solid-js mergeProps
(function() {
  const originalGetOwnPropertyNames = Object.getOwnPropertyNames;
  Object.getOwnPropertyNames = function(obj) {
    const names = originalGetOwnPropertyNames(obj);
    if (obj && (typeof obj === 'function' || Object.prototype.toString.call(obj) === '[object Arguments]')) {
      return names.filter(function(name) {
        return name !== 'caller' && name !== 'callee' && name !== 'arguments';
      });
    }
    return names;
  };
})();

import { createRenderer, Config, loadFonts } from "@solidtv/solid";
import { AB_RUN, AB_ARM, installProbe } from "./domab/probe";
import type { RendererMain } from "@solidtv/renderer";
import { Inspector } from "@solidtv/renderer/inspector";
import { FocusStackProvider, lazy } from "@solidtv/solid/primitives";
import { createHashRouter, KeepAliveRoute } from "@solidtv/solid/primitives/router";
import { useNavigate } from "@solidjs/router";
import App from "./pages/App";
import Browse from "./pages/Browse";
import TMDB from "./pages/TMDB";
import DestroyPage from "./pages/Destroy";
import { tmdbData, destroyData } from "./api/tmdbData";
import NotFound from "./pages/NotFound";
import fonts from "./fonts";
import { browsePreload } from "./api/browsePreload";
import { entityPreload } from "./api/entityPreload";
import LeftNavWrapper from "./pages/LeftNavWrapper";
import theme from "theme";
import {
  Rounded,
  RoundedWithShadow,
  RoundedWithBorder,
  RoundedWithBorderAndShadow,
  RadialGradient,
  LinearGradient,
  HolePunch,
  RadialProgress
} from "@solidtv/renderer/shaders";

// Which Vite bundle is this device actually running? import.meta.env.LEGACY is
// rewritten to `true` only in the legacy (nomodule) chunk and `false` in the
// modern (module) chunk — so this reports the bundle the TV loaded. Stored as a
// global so any page (e.g. Benchmark) can display it.
window.bundleType = import.meta.env.LEGACY ? "LEGACY (nomodule)" : "MODERN (module)";
console.log(`[bundle] Loaded ${window.bundleType} build`);

const Player = lazy(() => import("./pages/Player"));
const Grid = lazy(() => import("./pages/Grid"));
const Loops = lazy(() => import("./pages/Loops"));
const Infinite = lazy(() => import("./pages/Infinite"));
const TMDBGrid = lazy(() => import("./pages/TMDBGrid"));
const Portal = lazy(() => import("./pages/Portal"));
const MatrixPage = lazy(() => import("./pages/Matrix"));
const TextPage = lazy(() => import("./pages/Text"));
const TextPosterPage = lazy(() => import("./pages/TextPoster"));
const CreatePage = lazy(() => import("./pages/Create"));
const ViewportPage = lazy(() => import("./pages/Viewport"));
const PositioningPage = lazy(() => import("./pages/Positioning"));
const LayoutPage = lazy(() => import("./pages/Layout"));
const FocusBasicsPage = lazy(() => import("./pages/FocusBasics"));
const KeyHandlingPage = lazy(() => import("./pages/KeyHandling"));
const TransitionsPage = lazy(() => import("./pages/Transitions"));
const ComponentsPage = lazy(() => import("./pages/Components"));
const FocusHandlingPage = lazy(() => import("./pages/FocusHandling"));
const GradientsPage = lazy(() => import("./pages/Gradients"));
const FlexPage = lazy(() => import("./pages/Flex"));
const FlexGrowPage = lazy(() => import("./pages/FlexGrow"));
const FlexMenuPage = lazy(() => import("./pages/FlexMenu"));
const FlexSizePage = lazy(() => import("./pages/FlexSize"));
const FlexColumnSizePage = lazy(() => import("./pages/FlexColumnSize"));
const FlexColumnPage = lazy(() => import("./pages/FlexColumn"));
const ButtonsMaterialPage = lazy(() => import("./pages/ButtonsMaterial"));
const SuperFlexPage = lazy(() => import("./pages/SuperFlex"));
const Entity = lazy(() => import("./pages/Entity"));
const People = lazy(() => import("./pages/People"));
const FireboltPage = lazy(() => import("./pages/Firebolt"));
const LoginPage = lazy(() => import("./pages/Login"));
const VirtualPage = lazy(() => import("./pages/Virtual"));
const TagsPage = lazy(() => import("./pages/Tags"));
const ImagePerformance = lazy(() => import("./pages/ImagePerformance"));
const LargeImagePerformance = lazy(() => import("./pages/LargeImagePerformance"));
const MixedImagePerformance = lazy(() => import("./pages/MixedImagePerformance"));
const TextureCompressionPerformance = lazy(() => import("./pages/TextureCompressionPerformance"));
const ComplexFlexPage = lazy(() => import("./pages/ComplexFlex"));
const ComplexFlexCapsPage = lazy(() => import("./pages/ComplexFlexCaps"));
const BenchmarkPage = lazy(() => import("./pages/Benchmark"));
const RendererVersionsPage = lazy(() => import("./pages/RendererVersions"));
const TextCenteringPage = lazy(() => import("./pages/TextCentering"));
const CountdownTimerPage = lazy(() => import("./pages/CountdownTimer"));
const CustomButtonsPage = lazy(() => import("./pages/CustomButtons"));
const FlexJustifyWidthPage = lazy(() => import("./pages/FlexJustifyWidth"));

// Solid Router 2.0 has no <Navigate>: a redirect is a navigate() call made
// while the route's component sets up.
const HomeRedirect = () => {
  useNavigate()("/browse/all", { replace: true });
  return null;
};

// Routes are data in Solid Router 2.0: the table is handed to the router when
// it is created, and a nested <Route> is a `children` array.
const Router = createHashRouter({
  routes: [
    {
      path: "/",
      component: LeftNavWrapper,
      children: [
        { path: "/", component: HomeRedirect },
        {
          path: "/examples",
          component: Portal,
          children: [{ path: "/" }, { path: "/tmdb", component: TMDB, preload: tmdbData }]
        },
        KeepAliveRoute({ id: "browse", path: "/browse/:filter", component: Browse, preload: browsePreload }),
        { path: "/loops", component: Loops, preload: tmdbData },
        { path: "/infinite", component: Infinite, preload: tmdbData },
        { path: "/tmdbgrid", component: TMDBGrid, preload: tmdbData },
        { path: "/virtual", component: VirtualPage, preload: tmdbData },
        { path: "/destroy", component: DestroyPage, preload: destroyData },
        { path: "/grid", component: Grid },
        { path: "/matrix", component: MatrixPage },
        { path: "/text", component: TextPage },
        { path: "/firebolt", component: FireboltPage },
        { path: "/login", component: LoginPage },
        { path: "/nested", component: lazy(() => import("./pages/Nested")) },
        { path: "/textposter", component: TextPosterPage },
        { path: "/textcentering", component: TextCenteringPage },
        { path: "/countdown", component: CountdownTimerPage },
        { path: "/custombuttons", component: CustomButtonsPage },
        { path: "/positioning", component: PositioningPage },
        { path: "/layout", component: LayoutPage },
        { path: "/focusbasics", component: FocusBasicsPage },
        { path: "/transitions", component: TransitionsPage },
        { path: "/components", component: ComponentsPage },
        { path: "/focushandling", component: FocusHandlingPage },
        { path: "/keyhandling", component: KeyHandlingPage },
        { path: "/gradients", component: GradientsPage },
        { path: "/flex", component: FlexPage },
        { path: "/create", component: CreatePage },
        { path: "/viewport", component: ViewportPage },
        { path: "/flexsize", component: FlexSizePage },
        { path: "/flexmenu", component: FlexMenuPage },
        { path: "/flexcolumnsize", component: FlexColumnSizePage },
        { path: "/flexcolumn", component: FlexColumnPage },
        { path: "/flexgrow", component: FlexGrowPage },
        { path: "/flexjustifywidth", component: FlexJustifyWidthPage },
        { path: "/keepalive", component: lazy(() => import("./pages/KeepAlive.jsx")) },
        { path: "/suspense", component: lazy(() => import("./pages/suspense.jsx")) },
        { path: "/superflex", component: SuperFlexPage },
        { path: "/tags", component: TagsPage },
        { path: "/buttonsmaterial", component: ButtonsMaterialPage },
        { path: "/entity/people/:id", component: People },
        { path: "/entity/:type/:id", component: Entity, preload: entityPreload },
        { path: "/image-performance", component: ImagePerformance },
        { path: "/large-image-performance", component: LargeImagePerformance },
        { path: "/mixed-image-performance", component: MixedImagePerformance },
        { path: "/texture-compression-performance", component: TextureCompressionPerformance },
        { path: "/complexflex", component: ComplexFlexPage },
        { path: "/complexflexcaps", component: ComplexFlexCapsPage },
        { path: "/benchmark", component: BenchmarkPage, preload: tmdbData },
        { path: "/domab", component: TMDB, preload: tmdbData },
        { path: "/versions", component: RendererVersionsPage },
        { path: "*all", component: NotFound }
      ]
    },
    { path: "/player", children: [{ path: "/:id", component: Player }] }
  ]
});


let numImageWorkers = (typeof window !== "undefined" && window.createImageBitmap) ? 1 : 0;
const urlParams = new URLSearchParams(window.location.search);
const numWorkers = urlParams.get("numImageWorkers");
const screenSize = urlParams.get("size") || "default";
const animationsEnabled = urlParams.get("animate") || "true";
// Off by default — enable with ?contextSpy=true to capture per-frame WebGL call counts
const enableContextSpy = urlParams.get("contextSpy") === "true";
// Off by default (renderer requests a WebGL1 context) — force WebGL2 with ?webgl2=true
const forceWebGL2 = urlParams.get("webgl2") === "true";
// Renderer frame cap. 0 (the default) leaves the limiter off and draws on every
// rAF callback; pass ?targetFPS=60 to cap at the panel rate for A/B runs.
const targetFPSParam = urlParams.get("targetFPS");
const targetFPS = targetFPSParam ? parseFloat(targetFPSParam) : 0;
// WebGL context power preference — ?powerPreference=default|high-performance|low-power.
// Left unset so the renderer's own default applies.
const powerPreference = urlParams.get("powerPreference") as WebGLPowerPreference | null;
const textBaseline = urlParams.get("textBaseline") as
  | "optical"
  | "cap"
  | "x"
  | "linebox"
  | null;

if (numWorkers) {
  numImageWorkers = parseInt(numWorkers);
}

// Logical ratio scales the 1080p design space to the window; physical ratio
// controls how many real pixels back each logical one. When the window is at
// least 1080p tall we already have enough pixels, so stay at 1 and avoid
// rendering above the panel's needs; below that, fall back to the device's own
// ratio. Override with ?size= for A/B runs.
const logicalDPR = window.innerHeight / 1080;
const devicePixelRatio = window.devicePixelRatio || 1;
const physicalDPR =
  {
    low: 0.666667,
    medium: 0.8,
    high: 1,
    xhigh: 1.5,
    ultra: 2,
    default: logicalDPR >= 1 ? 1 : devicePixelRatio
  }[screenSize] ?? 1;

const logFps = true;
Config.debug = false;
// Config.keyDebug = true;
Config.animationsEnabled = animationsEnabled === "true";
Config.fontSettings.fontFamily = "Roboto";
Config.fontSettings.color = theme.textPrimary;
Config.fontSettings.fontSize = 32;
// DOM vs WebGL A/B: ?renderer=dom switches to the DOM renderer (the build
// must define SOLIDTV_DOM_RENDERING). Off unless asked for.
Config.domRendererEnabled = AB_ARM === "dom";
Config.focusHistoryDebug = 5;
// Config.focusDebug = true;

// Left unset so the renderer's own default (25ms in 2.x, 10ms in 1.x) applies
// rather than pinning it here. The device clock is 1ms-granular, so the budget
// carries about +-1ms of slack either way.
// Override per run with ?textureProcessingTimeLimit=N.
const textureProcessingTimeLimitParam = urlParams.get("textureProcessingTimeLimit");
const textureProcessingTimeLimit = textureProcessingTimeLimitParam ? parseFloat(textureProcessingTimeLimitParam) : undefined;

Config.rendererOptions = {
  // No FPS telemetry in A/B runs: the DOM renderer has none to match.
  fpsUpdateInterval: logFps && !AB_RUN ? 300 : 0,
  inspector: import.meta.env.DEV ? Inspector : undefined,
  textureMemory: {
    criticalThreshold: 200e6,
    targetThresholdLevel: 0.8
  },
  textureProcessingTimeLimit,
  numImageWorkers, // temp fix for renderer bug
  imageDecodeConcurrency: (typeof window !== "undefined" && window.createImageBitmap) ? 4 : 2, // limit concurrent main-thread fetches/decodes on low-end TVs
  // Set the resolution based on window height
  // 720p = 0.666667, 1080p = 1, 1440p = 1.5, 2160p = 2
  deviceLogicalPixelRatio: logicalDPR,
  devicePhysicalPixelRatio: physicalDPR,
  createImageBitmapSupport: "auto",
  boundsMargin: 475,
  targetFPS,
  enableContextSpy,
  forceWebGL2
};

if (powerPreference) {
  Config.rendererOptions.powerPreference = powerPreference;
}

if (textBaseline) {
  Config.rendererOptions.textBaselineMode = textBaseline;
}

// Chrome 38 has no ResizeObserver, which the DOM renderer's constructor uses
// to follow the canvas size. The window never resizes on a TV.
if (Config.domRendererEnabled && typeof (window as any).ResizeObserver === "undefined") {
  (window as any).ResizeObserver = function () {
    return { observe() {}, unobserve() {}, disconnect() {} };
  };
}

// Delay initialization to allow the browser to perform a first paint of the splash screen
requestAnimationFrame(() => {
  setTimeout(() => {
    const { renderer, render } = createRenderer();
    installProbe(renderer);
    if (AB_RUN) {
      // Same for both arms: no splash fade (the DOM renderer emits no idle).
      const splash = document.getElementById("splash");
      if (splash) splash.parentNode!.removeChild(splash);
    }
    let idleFired = false;
    renderer.on('idle', () => {
      if (!idleFired) {
        idleFired = true;
        const splash = document.getElementById('splash');
        if (splash) {
          splash.classList.add('fade-out');
          setTimeout(() => {
            splash.remove();
          }, 500);
        }
      }
    });
    loadFonts(fonts);
    // Shaders are WebGL-only; the DOM renderer has no registerShaderType.
    const shaders = renderer as RendererMain;
    if (typeof shaders.registerShaderType === "function") {
    shaders.registerShaderType("rounded", Rounded);
    shaders.registerShaderType("roundedWithBorder", RoundedWithBorder);
    shaders.registerShaderType("roundedWithShadow", RoundedWithShadow);
    shaders.registerShaderType("roundedWithBorderWithShadow", RoundedWithBorderAndShadow);
    shaders.registerShaderType("radialGradient", RadialGradient);
    shaders.registerShaderType("linearGradient", LinearGradient);
    shaders.registerShaderType("holePunch", HolePunch);
    shaders.registerShaderType("radialProgress", RadialProgress);
    }
    render(() => (
      <FocusStackProvider>
        <Router>{(props) => <App {...props} />}</Router>
      </FocusStackProvider>
    ));
  }, 0);
});
