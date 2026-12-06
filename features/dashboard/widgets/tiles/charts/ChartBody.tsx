"use client";

import type { BodyProps } from "../shared";
import { Age } from "./Age";
import { Burnup } from "./Burnup";
import { Cycle } from "./Cycle";
import type { ChartData } from "./chart-parts";
import { Distribution } from "./Distribution";
import { Flow } from "./Flow";
import { Matrix } from "./Matrix";
import { CumulativeFlow, TimeInStatus } from "./StatusFlow";
import { Workload } from "./Workload";

/** The chart kinds. Colors come from the data where it has its own
 *  (statuses, priorities, labels); time series use the chart tokens. */
export function ChartBody(props: BodyProps & { data: ChartData }) {
  const { data } = props;
  switch (data.type) {
    case "distribution":
      return <Distribution {...props} data={data} />;
    case "flow":
      return <Flow {...props} data={data} />;
    case "burnup":
      return <Burnup {...props} data={data} />;
    case "cycle":
      return <Cycle {...props} data={data} />;
    case "age":
      return <Age {...props} data={data} />;
    case "matrix":
      return <Matrix {...props} data={data} />;
    case "workload":
      return <Workload {...props} data={data} />;
    case "cfd":
      return <CumulativeFlow {...props} data={data} />;
    case "timeInStatus":
      return <TimeInStatus {...props} data={data} />;
  }
}
