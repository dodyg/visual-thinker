/** Direct dependencies that ship in the app (not build or test tools). Keep in step with package.json and Directory.Packages.props. */
export interface Credit {
  name: string;
  url: string;
}

export const CREDITS: readonly Credit[] = [
  { name: "NeoAstra", url: "https://github.com/NeoAstra/NeoAstra" },
  { name: "SkiaSharp", url: "https://github.com/mono/SkiaSharp" },
  { name: "Svg.Skia", url: "https://github.com/wieslawsoltes/Svg.Skia" },
  { name: "Model Context Protocol C# SDK", url: "https://github.com/modelcontextprotocol/csharp-sdk" },
  { name: ".NET runtime and libraries", url: "https://github.com/dotnet/runtime" },
  { name: "React", url: "https://github.com/facebook/react" },
  { name: "React Flow (xyflow)", url: "https://github.com/xyflow/xyflow" },
  { name: "ELK.js", url: "https://github.com/kieler/elkjs" },
  { name: "d3-hierarchy", url: "https://github.com/d3/d3-hierarchy" },
  { name: "Immer", url: "https://github.com/immerjs/immer" },
  { name: "Zustand", url: "https://github.com/pmndrs/zustand" },
  { name: "Radix UI", url: "https://github.com/radix-ui/primitives" },
  { name: "shadcn/ui", url: "https://github.com/shadcn-ui/ui" },
  { name: "Tailwind CSS", url: "https://github.com/tailwindlabs/tailwindcss" },
  { name: "tw-animate-css", url: "https://github.com/Wombosvideo/tw-animate-css" },
  { name: "tailwind-merge", url: "https://github.com/dcastil/tailwind-merge" },
  { name: "class-variance-authority", url: "https://github.com/joe-bell/cva" },
  { name: "clsx", url: "https://github.com/lukeed/clsx" },
  { name: "Lucide", url: "https://github.com/lucide-icons/lucide" },
  { name: "Sonner", url: "https://github.com/emilkowalski/sonner" },
  { name: "next-themes", url: "https://github.com/pacocoursey/next-themes" },
  { name: "Nano ID", url: "https://github.com/ai/nanoid" },
];
