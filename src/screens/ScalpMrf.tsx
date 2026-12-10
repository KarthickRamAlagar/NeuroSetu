import { useState } from "react";
import { useApp } from "../store";
import { Gate, fmt } from "../ui";
import { ScalpMap } from "../charts";
import { REGION_EDGES, propagateScalpMRF, solveScalpMRF, fromRegionValues, toRegionValues } from "../engine/mrfEngine";
import { PageNav, useBase } from "./shared";

export default function ScalpMrf({ embedded = false }: { embedded?: boolean }) {
  const { session } = useApp(); useBase();
  const [k, setK] = useState(30);
  const z = session.eegStats.regionZScores, smooth = z ? toRegionValues(propagateScalpMRF(fromRegionValues(z), REGION_EDGES, k)) : null, exact = z ? toRegionValues(solveScalpMRF(fromRegionValues(z))) : null;
  return (
    <Gate>
      {!embedded && <h1>Scalp Markov random field</h1>}
      <p className="muted">An undirected model over the five scalp regions. Neighbouring regions share information, so one noisy region is pulled toward its neighbours while broad slowing stays visible.</p>
      <section className="card">
        <div className="grid g2">
          <div className="row pair" style={{ justifyContent: "space-around", flexWrap: "nowrap" }}><ScalpMap z={z} title="raw z" /><ScalpMap z={smooth} title={`after ${k} MRF iterations`} /></div>
          <div>
            <label htmlFor="k">Smoothing iterations: {k}</label><input id="k" type="range" min={0} max={50} value={k} onChange={(e) => setK(Number(e.target.value))} />
            <p className="muted">Edges join neighbouring regions: frontal–central, central–parietal, parietal–occipital, frontal–temporal, central–temporal, temporal–parietal, temporal–occipital. Each iteration moves a region toward the average of its own reading and its neighbours'.</p>
            {exact && z && <small className="muted">Exact solution of the same model: {fmt(exact.frontal)} / {fmt(exact.central)} / {fmt(exact.temporal)} / {fmt(exact.parietal)} / {fmt(exact.occipital)} (frontal, central, temporal, parietal, occipital). Regions that are not neighbours are independent given their neighbours.</small>}
            {!z && <p className="muted">No EEG streamed yet. Go back to EEG & Stats and press Play or Step.</p>}
          </div>
        </div>
      </section>
      {!embedded && <PageNav back="/workspace" next="/report" nextLabel="Report" testId="mrf-next" />}
    </Gate>
  );
}
