/**
 * Tipos compartidos del motor de renderizado Dionisio.
 * Cada estructura refleja 1:1 los crates del workspace Rust (crates/dionisio-*).
 */

export interface DomNode {
  id: number;
  kind: 'element' | 'text' | 'comment';
  tagName?: string;
  attributes: Record<string, string>;
  text?: string;
  children: DomNode[];
}

export interface HtmlToken {
  type: 'startTag' | 'endTag' | 'selfClosing' | 'text' | 'comment';
  name?: string;
  attributes?: Record<string, string>;
  value?: string;
}

export type Combinator = 'descendant' | 'child';

export interface AttributeSelector {
  name: string;
  op?: '=' | '~=' | '^=' | '$=' | '*=' | '|=';
  value?: string;
}

export interface SimpleSelector {
  tagName?: string;
  id?: string;
  classes: string[];
  attributes: AttributeSelector[];
  pseudo?: string;
  pseudoClasses: string[];
  isPseudoElement?: boolean;
  isUniversal?: boolean;
}

export type Specificity = [number, number, number]; // [id, class/pseudo, tag]

export interface SelectorSegment {
  simple: SimpleSelector;
  combinatorToPrev?: Combinator;
}

export interface Selector {
  segments: SelectorSegment[];
  specificity: Specificity;
  raw: string;
}

export interface Declaration {
  name: string;
  value: string;
  important?: boolean;
}

export interface CssRule {
  selectors: Selector[];
  declarations: Declaration[];
  order: number;
}

export interface MatchedRule {
  specificity: Specificity;
  rule: CssRule;
  selector: string;
  importantCount: number;
}

export type PropertyMap = Record<string, string>;

export interface StyledNode {
  node: DomNode;
  specifiedValues: PropertyMap;
  matchedRules: MatchedRule[];
  children: StyledNode[];
}

export interface EdgeSizes {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface EdgeColors {
  top: string;
  right: string;
  bottom: string;
  left: string;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Dimensions {
  content: Rect;
  padding: EdgeSizes;
  border: EdgeSizes;
  margin: EdgeSizes;
}

export type BoxType =
  | 'block'
  | 'flex'
  | 'grid'
  | 'table'
  | 'table-row'
  | 'table-cell'
  | 'list-item'
  | 'inline-block'
  | 'inline'
  | 'text'
  | 'input';

export interface TextLine {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  font: string;
  fontSize: number;
  fontWeight: number;
  fontStyle: string;
  fontFamily: string;
  color: string;
  bgColor?: string;
  padX?: number;
  padY?: number;
  radius?: number;
  underline: boolean;
  letterSpacing: number;
  opacity: number;
  href?: string;
  action?: string;
  nodeId: number;
}

export interface LayoutBox {
  id: number;
  boxType: BoxType;
  dimensions: Dimensions;
  styledNode: StyledNode | null;
  children: LayoutBox[];
  lines?: TextLine[];
  href?: string;
  action?: string;
  inputName?: string;
  inputPlaceholder?: string;
  listMarker?: string;
  gridTracks?: number[];
  gridColumnGap?: number;
  gridRowGap?: number;
  gridColumnSpan?: number;
  isSubgrid?: boolean;
  isRowSubgrid?: boolean;
}

export interface ParsedShadow {
  offsetX: number;
  offsetY: number;
  blur: number;
  color: string;
}

export interface ParsedGradient {
  angleDeg: number;
  stops: string[];
}

export type DisplayCommand =
  | {
      kind: 'shadow';
      rect: Rect;
      radius: number;
      shadow: ParsedShadow;
      nodeId: number;
      label: string;
    }
  | {
      kind: 'solidRect';
      rect: Rect;
      color: string;
      radius: number;
      opacity: number;
      nodeId: number;
      label: string;
    }
  | {
      kind: 'gradientRect';
      rect: Rect;
      gradient: ParsedGradient;
      radius: number;
      opacity: number;
      nodeId: number;
      label: string;
    }
  | {
      kind: 'border';
      rect: Rect;
      widths: EdgeSizes;
      colors: EdgeColors;
      radius: number;
      opacity: number;
      nodeId: number;
      label: string;
    }
  | {
      kind: 'textRun';
      text: string;
      x: number;
      y: number;
      width: number;
      height: number;
      font: string;
      fontSize: number;
      color: string;
      bgColor?: string;
      padX?: number;
      padY?: number;
      radius?: number;
      underline: boolean;
      letterSpacing: number;
      opacity: number;
      nodeId: number;
      label: string;
    }
  | {
      kind: 'rule';
      x: number;
      y: number;
      width: number;
      color: string;
      thickness: number;
      nodeId: number;
      label: string;
    }
  | {
      kind: 'inputBox';
      rect: Rect;
      name: string;
      placeholder: string;
      radius: number;
      bgColor: string;
      borderColor: string;
      borderWidth: number;
      font: string;
      fontSize: number;
      color: string;
      nodeId: number;
      label: string;
    };

export interface PipelineMetrics {
  tokenizeMs: number;
  domMs: number;
  cssMs: number;
  styleMs: number;
  layoutMs: number;
  paintMs: number;
  totalMs: number;
  tokenCount: number;
  domNodeCount: number;
  cssRuleCount: number;
  layoutBoxCount: number;
  displayCommandCount: number;
  canvasHeight: number;
}

export interface RenderResult {
  tokens: HtmlToken[];
  dom: DomNode;
  inlineCss: string;
  rules: CssRule[];
  styleTree: StyledNode;
  layoutTree: LayoutBox;
  displayList: DisplayCommand[];
  metrics: PipelineMetrics;
}

export interface PaintLayers {
  backgrounds: boolean;
  borders: boolean;
  shadows: boolean;
  text: boolean;
  boxOverlay: boolean;
  layoutGrid: boolean;
}

export interface EngineInteractiveState {
  inputValues: Record<string, string>;
  focusedInput: string | null;
  hoveredNodeId: number | null;
}

export interface HitResult {
  box: LayoutBox;
  href?: string;
  action?: string;
  inputName?: string;
}
