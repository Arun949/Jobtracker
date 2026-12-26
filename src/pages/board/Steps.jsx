import { statusLabel } from "../../ui/parts";

const STAGES = ["saved", "applied", "interview", "offer"];

/* How far an application got: a dot per stage, ending in "Rejected" where it stopped */
export default function Steps({ card }) {
    const seen = [card.status, ...(card.status_history || []).map(h => h.status)].map(s => STAGES.indexOf(s));
    const rejected = card.status === "rejected";
    const reached = rejected ? Math.max(1, ...seen) : STAGES.indexOf(card.status);
    const stop = rejected ? Math.min(reached + 1, STAGES.length - 1) : -1;
    return (
        <ol className="steps" aria-label={`Progress: ${statusLabel(card.status)}`}>
            {STAGES.map((stage, i) => (
                <li key={stage} className={i === stop ? "stop" : i <= reached && (!rejected || i < stop) ? "done" : ""} aria-current={i === (rejected ? stop : reached) ? "step" : undefined}>
                    <span>{i === stop ? "Rejected" : statusLabel(stage)}</span><i />
                </li>
            ))}
        </ol>
    );
}
