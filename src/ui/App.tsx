import { useState } from "react";
import { Board } from "./Board.js";
import { Lab } from "./Lab.js";
import "./styles.css";

export function App() {
  const [tab, setTab] = useState<"lab" | "board">("lab");
  return (
    <div className="wrap">
      <h1 style={{ font: "600 20px ui-sans-serif, system-ui" }}>Lane — DMV queue lab</h1>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "lab"} onClick={() => setTab("lab")}>
          Simulator
        </button>
        <button role="tab" aria-selected={tab === "board"} onClick={() => setTab("board")}>
          Interventions
        </button>
      </div>
      {tab === "lab" ? <Lab /> : <Board />}
    </div>
  );
}
