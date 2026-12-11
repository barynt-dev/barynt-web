"use client";

import type { ReactNode } from "react";
import type { WidgetData } from "../types";
import { BlocksBody } from "./BlocksBody";
import { ChartBody } from "./charts/ChartBody";
import { EmbedBody } from "./EmbedBody";
import { dashboardLinksView, Shortcuts } from "./LinkTiles";
import { ListBody } from "./ListBody";
import { NumberBody } from "./NumberBody";
import type { BodyProps } from "./shared";
import { TeamBody } from "./TeamBody";

type WidgetDataType = WidgetData["type"];
type DataOf = { [Kind in WidgetDataType]: Extract<WidgetData, { type: Kind }> };
type TypedData<Kind extends WidgetDataType> = {
  [Type in Kind]: DataOf[Type] & { type: Type };
}[Kind];

type DashboardWidgetViews = {
  [Kind in WidgetDataType]: {
    render: (
      props: BodyProps & { data: DataOf[Kind]; title: string },
    ) => ReactNode;
    sample?: () => DataOf[Kind];
  };
};

export const dashboardWidgetViews = {
  blocks: { render: (props) => <BlocksBody {...props} /> },
  embed: { render: (props) => <EmbedBody {...props} /> },
  kpi: { render: (props) => <NumberBody {...props} /> },
  progress: { render: (props) => <NumberBody {...props} /> },
  members: { render: (props) => <TeamBody {...props} /> },
  teams: { render: (props) => <TeamBody {...props} /> },
  labels: { render: (props) => <TeamBody {...props} /> },
  projects: { render: (props) => <TeamBody {...props} /> },
  links: dashboardLinksView,
  shortcuts: {
    render: ({ data, widget }) => (
      <Shortcuts
        data={data}
        chosen={widget.config.shortcuts}
        links={widget.config.links}
      />
    ),
  },
  attention: { render: (props) => <ListBody {...props} /> },
  issues: { render: (props) => <ListBody {...props} /> },
  about: { render: (props) => <ListBody {...props} /> },
  activity: { render: (props) => <ListBody {...props} /> },
  note: { render: (props) => <ListBody {...props} /> },
  distribution: { render: (props) => <ChartBody {...props} /> },
  flow: { render: (props) => <ChartBody {...props} /> },
  burnup: { render: (props) => <ChartBody {...props} /> },
  cycle: { render: (props) => <ChartBody {...props} /> },
  workload: { render: (props) => <ChartBody {...props} /> },
  matrix: { render: (props) => <ChartBody {...props} /> },
  age: { render: (props) => <ChartBody {...props} /> },
  cfd: { render: (props) => <ChartBody {...props} /> },
  timeInStatus: { render: (props) => <ChartBody {...props} /> },
} satisfies DashboardWidgetViews;

type WidgetWithOwnSample = {
  [Kind in WidgetDataType]: "sample" extends keyof (typeof dashboardWidgetViews)[Kind]
    ? Kind
    : never;
}[WidgetDataType];

export function hasWidgetSample(
  type: WidgetDataType,
): type is WidgetWithOwnSample {
  return "sample" in dashboardWidgetViews[type];
}

export function renderWidgetBody<Kind extends WidgetDataType>(
  data: TypedData<Kind>,
  body: BodyProps,
  title: string,
) {
  const views: DashboardWidgetViews = dashboardWidgetViews;
  return views[data.type].render({ ...body, data, title });
}
