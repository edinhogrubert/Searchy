export type StudioComponentType =
  | 'hero_banner'
  | 'categories'
  | 'flash_offers'
  | 'releases'
  | 'lookbook'
  | 'live_commerce'
  | 'achadinhos_showcase'
  | 'catalog_grid'
  | 'editorial_story';

export type StudioWidth = '50%' | '100%';

export type StudioHeadingFont = 'Cormorant Garamond' | 'Playfair Display' | 'Plus Jakarta Sans';
export type StudioBodyFont = 'Plus Jakarta Sans' | 'DM Sans';

export interface StudioComponentStyle {
  backgroundColor: string;
  textColor: string;
  backgroundOpacity: number; // 0 to 100
  borderRadius: number; // 0, 6, 12, 16
  paddingY: number; // 20 to 56
}

export interface StudioComponentConfig {
  id: string;
  type: StudioComponentType;
  name: string;
  subtitle: string;
  ctaLabel: string;
  visible: boolean;
  width: StudioWidth;
  style: StudioComponentStyle;
}

export interface StudioThemeConfig {
  presetName: string;
  canvasColor: string;
  surfaceColor: string;
  accentColor: string;
  headingFont: StudioHeadingFont;
  bodyFont: StudioBodyFont;
}

export interface StudioLayoutState {
  theme: StudioThemeConfig;
  components: StudioComponentConfig[];
}

export interface StudioColorSwatch {
  name: string;
  hex: string;
}

export const STUDIO_COLOR_PALETTE: StudioColorSwatch[] = [
  { name: 'Ônix', hex: '#171717' },
  { name: 'Marfim', hex: '#F8F6F1' },
  { name: 'Areia', hex: '#D8CBBB' },
  { name: 'Champagne', hex: '#A58B64' },
  { name: 'Bordô', hex: '#652D3C' },
  { name: 'Café Atelier', hex: '#3D362D' },
  { name: 'Azul Noite', hex: '#253759' },
  { name: 'Branco Puro', hex: '#FFFFFF' },
];

export interface StudioLibraryTemplate {
  type: StudioComponentType;
  name: string;
  subtitle: string;
  ctaLabel: string;
  defaultWidth: StudioWidth;
  defaultBg: string;
}

export const STUDIO_COMPONENT_LIBRARY: StudioLibraryTemplate[] = [
  {
    type: 'hero_banner',
    name: 'Banner principal',
    subtitle: 'Essência em cada detalhe.',
    ctaLabel: 'Conheça a coleção',
    defaultWidth: '100%',
    defaultBg: '#D8CBBB',
  },
  {
    type: 'categories',
    name: 'Categorias',
    subtitle: 'Explore nossa coleção',
    ctaLabel: 'Ver categoria',
    defaultWidth: '100%',
    defaultBg: '#FFFFFF',
  },
  {
    type: 'flash_offers',
    name: 'SuperOfertas & Cupons',
    subtitle: 'Ofertas relâmpago com contagem regressiva e cupom ativo',
    ctaLabel: 'Ver mais',
    defaultWidth: '100%',
    defaultBg: '#FFFFFF',
  },
  {
    type: 'releases',
    name: 'Lançamentos',
    subtitle: 'Peças exclusivas',
    ctaLabel: 'Conheça a peça',
    defaultWidth: '50%',
    defaultBg: '#D8CBBB',
  },
  {
    type: 'lookbook',
    name: 'Lookbook',
    subtitle: 'Inspire-se',
    ctaLabel: 'Explorar looks',
    defaultWidth: '50%',
    defaultBg: '#652D3C',
  },
  {
    type: 'live_commerce',
    name: 'Live Commerce',
    subtitle: 'Experiência Searchy',
    ctaLabel: 'Assistir apresentação',
    defaultWidth: '50%',
    defaultBg: '#171717',
  },
  {
    type: 'achadinhos_showcase',
    name: 'Vitrine de Achadinhos',
    subtitle: 'Curadoria de links de lojas parceiras com busca rápida por código',
    ctaLabel: 'Ver todos os achadinhos',
    defaultWidth: '100%',
    defaultBg: '#FFFDF9',
  },
  {
    type: 'catalog_grid',
    name: 'Acervo Searchy',
    subtitle: 'Curadoria permanente em linho, alfaiataria e seda',
    ctaLabel: 'Ver detalhes',
    defaultWidth: '100%',
    defaultBg: '#F8F6F1',
  },
  {
    type: 'editorial_story',
    name: 'História do Atelier',
    subtitle: 'Design autoral by Edson Grubert com tecidos nobres e corte preciso.',
    ctaLabel: 'Conhecer o Atelier',
    defaultWidth: '100%',
    defaultBg: '#171717',
  },
];

function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) {
    return { r: 248, g: 246, b: 241 };
  }
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = parseHexRgb(hex);
  const linearize = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function getContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function getReadableTextColor(bgHex: string, opacityPercent: number = 100, canvasHex: string = '#F8F6F1'): string {
  const bg = parseHexRgb(bgHex);
  const canvas = parseHexRgb(canvasHex);
  const alpha = Math.min(1, Math.max(0, opacityPercent / 100));
  const blendedR = Math.round(bg.r * alpha + canvas.r * (1 - alpha));
  const blendedG = Math.round(bg.g * alpha + canvas.g * (1 - alpha));
  const blendedB = Math.round(bg.b * alpha + canvas.b * (1 - alpha));
  const blendedHex =
    '#' +
    [blendedR, blendedG, blendedB]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('');

  const darkContrast = getContrastRatio('#171717', blendedHex);
  const lightContrast = getContrastRatio('#F8F6F1', blendedHex);
  return darkContrast >= lightContrast ? '#171717' : '#F8F6F1';
}

export function hexToRgba(hex: string, opacityPercent: number): string {
  const { r, g, b } = parseHexRgb(hex);
  const alpha = Math.min(1, Math.max(0, opacityPercent / 100));
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
}

export function createDefaultStudioLayout(): StudioLayoutState {
  return {
    theme: {
      presetName: 'Editorial Marfim',
      canvasColor: '#F8F6F1',
      surfaceColor: '#FFFFFF',
      accentColor: '#652D3C',
      headingFont: 'Cormorant Garamond',
      bodyFont: 'Plus Jakarta Sans',
    },
    components: [
      {
        id: 'home-banner-01',
        type: 'hero_banner',
        name: 'Banner principal',
        subtitle: 'Essência em cada detalhe.',
        ctaLabel: 'Conheça a coleção',
        visible: true,
        width: '100%',
        style: {
          backgroundColor: '#D8CBBB',
          textColor: '#171717',
          backgroundOpacity: 100,
          borderRadius: 6,
          paddingY: 20,
        },
      },
      {
        id: 'home-categories-02',
        type: 'categories',
        name: 'Categorias',
        subtitle: 'Explore nossa coleção',
        ctaLabel: 'Explorar categoria',
        visible: true,
        width: '100%',
        style: {
          backgroundColor: '#FFFFFF',
          textColor: '#171717',
          backgroundOpacity: 100,
          borderRadius: 6,
          paddingY: 16,
        },
      },
      {
        id: 'home-flash-03',
        type: 'flash_offers',
        name: 'SuperOfertas & Cupons',
        subtitle: 'Ofertas relâmpago e cupom de boas-vindas',
        ctaLabel: 'Ver mais',
        visible: true,
        width: '100%',
        style: {
          backgroundColor: '#FFFFFF',
          textColor: '#171717',
          backgroundOpacity: 100,
          borderRadius: 6,
          paddingY: 20,
        },
      },
      {
        id: 'home-releases-03',
        type: 'releases',
        name: 'Lançamentos',
        subtitle: 'Peças exclusivas',
        ctaLabel: 'Conheça a peça',
        visible: true,
        width: '100%',
        style: {
          backgroundColor: '#F8F6F1',
          textColor: '#171717',
          backgroundOpacity: 100,
          borderRadius: 6,
          paddingY: 28,
        },
      },
      {
        id: 'home-lookbook-04',
        type: 'lookbook',
        name: 'Lookbook',
        subtitle: 'Inspire-se',
        ctaLabel: 'Explorar Lookbook',
        visible: true,
        width: '50%',
        style: {
          backgroundColor: '#652D3C',
          textColor: '#F8F6F1',
          backgroundOpacity: 100,
          borderRadius: 6,
          paddingY: 28,
        },
      },
      {
        id: 'home-live-05',
        type: 'live_commerce',
        name: 'Live Commerce',
        subtitle: 'Experiência Searchy',
        ctaLabel: 'Assistir apresentação',
        visible: true,
        width: '50%',
        style: {
          backgroundColor: '#171717',
          textColor: '#F8F6F1',
          backgroundOpacity: 100,
          borderRadius: 6,
          paddingY: 28,
        },
      },
      {
        id: 'home-catalog-06',
        type: 'catalog_grid',
        name: 'Acervo Searchy',
        subtitle: 'Curadoria permanente em linho, alfaiataria e seda',
        ctaLabel: 'Ver peça',
        visible: true,
        width: '100%',
        style: {
          backgroundColor: '#F8F6F1',
          textColor: '#171717',
          backgroundOpacity: 100,
          borderRadius: 6,
          paddingY: 32,
        },
      },
    ],
  };
}

export const STUDIO_THEME_PRESETS: Record<
  string,
  { label: string; description: string; layout: StudioLayoutState }
> = {
  'editorial-marfim': {
    label: 'Editorial Marfim',
    description: 'Identidade assinatura Searchy em Marfim, Areia e Bordô.',
    layout: createDefaultStudioLayout(),
  },
  'colecao-verao': {
    label: 'Coleção Verão',
    description: 'Clareza solar em linho natural, branco puro e champagne suave.',
    layout: {
      theme: {
        presetName: 'Coleção Verão',
        canvasColor: '#FFFFFF',
        surfaceColor: '#F8F6F1',
        accentColor: '#A58B64',
        headingFont: 'Cormorant Garamond',
        bodyFont: 'Plus Jakarta Sans',
      },
      components: createDefaultStudioLayout().components.map((comp) => {
        if (comp.type === 'hero_banner') {
          return {
            ...comp,
            subtitle: 'Leveza em linho puro para dias iluminados.',
            style: { ...comp.style, backgroundColor: '#F8F6F1', textColor: '#171717' },
          };
        }
        if (comp.type === 'lookbook') {
          return {
            ...comp,
            style: { ...comp.style, backgroundColor: '#D8CBBB', textColor: '#171717' },
          };
        }
        if (comp.type === 'live_commerce') {
          return {
            ...comp,
            style: { ...comp.style, backgroundColor: '#A58B64', textColor: '#171717' },
          };
        }
        return comp;
      }),
    },
  },
  'colecao-inverno': {
    label: 'Coleção Inverno',
    description: 'Tons profundos em Ônix, Café Atelier e Bordô estruturado.',
    layout: {
      theme: {
        presetName: 'Coleção Inverno',
        canvasColor: '#F8F6F1',
        surfaceColor: '#EDE6DB',
        accentColor: '#652D3C',
        headingFont: 'Playfair Display',
        bodyFont: 'DM Sans',
      },
      components: createDefaultStudioLayout().components.map((comp) => {
        if (comp.type === 'hero_banner') {
          return {
            ...comp,
            subtitle: 'Alfaiataria estruturada em lã fria e sarja nobre.',
            style: { ...comp.style, backgroundColor: '#3D362D', textColor: '#F8F6F1' },
          };
        }
        if (comp.type === 'categories') {
          return {
            ...comp,
            style: { ...comp.style, backgroundColor: '#D8CBBB', textColor: '#171717' },
          };
        }
        return comp;
      }),
    },
  },
  'black-friday': {
    label: 'Black Friday',
    description: 'Alto contraste editorial em Ônix e Champagne para ofertas selecionadas.',
    layout: {
      theme: {
        presetName: 'Black Friday',
        canvasColor: '#F8F6F1',
        surfaceColor: '#FFFFFF',
        accentColor: '#171717',
        headingFont: 'Plus Jakarta Sans',
        bodyFont: 'Plus Jakarta Sans',
      },
      components: createDefaultStudioLayout().components.map((comp) => {
        if (comp.type === 'hero_banner') {
          return {
            ...comp,
            subtitle: 'Curadoria exclusiva com condições especiais de temporada.',
            ctaLabel: 'Aproveitar seleção',
            style: { ...comp.style, backgroundColor: '#171717', textColor: '#F8F6F1' },
          };
        }
        if (comp.type === 'releases') {
          return {
            ...comp,
            style: { ...comp.style, backgroundColor: '#171717', textColor: '#F8F6F1' },
          };
        }
        return comp;
      }),
    },
  },
};
