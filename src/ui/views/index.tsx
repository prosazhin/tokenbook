import type { ReactNode } from 'react';
import type { ViewType } from '../../core/types.ts';
import ColorView from './ColorView.tsx';
import {
  BreakpointView,
  ColumnView,
  ContainerView,
  OpacityView,
  RadiusView,
  ScaleView,
  ShadowView,
  StrokeView,
  TableView,
} from './MeasureViews.tsx';
import MotionView from './MotionView.tsx';
import type { ViewProps } from './shared.tsx';
import TypographyView from './TypographyView.tsx';

export const VIEWS: Record<ViewType, (props: ViewProps) => ReactNode> = {
  color: ColorView,
  typography: TypographyView,
  scale: ScaleView,
  radius: RadiusView,
  stroke: StrokeView,
  opacity: OpacityView,
  shadow: ShadowView,
  breakpoint: BreakpointView,
  column: ColumnView,
  container: ContainerView,
  motion: MotionView,
  table: TableView,
};
