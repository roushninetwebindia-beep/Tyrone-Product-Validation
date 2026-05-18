import React from 'react';
// @ts-ignore
import "./Hero.css";
// @ts-ignore
import TowerSvg from "./TowerSvg";

const Hero: React.FC = () => {
  return (
    <section className="hero">
      <div className="hero-grid"></div>
      <div className="hero-glow"></div>
      <div className="hero-glow2"></div>
      <div className="scanlines"></div>

      <div className="hero-inner">
        {/* LEFT CONTENT */}
        <div className="hero-left">
          <div className="hero-eyebrow">SYS-731A-I &nbsp;·&nbsp; 4U Rackmount / Tower</div>
          <h1 className="hero-title">
            BUILT<br />
            FOR THE<br />
            <span className="accent-red">IMPOSSIBLE</span>
          </h1>
          <p className="hero-desc">
            Dual 4th Gen Intel® Xeon® Scalable architecture. 32 DDR5 DIMM channels. 
            8× PCIe 5.0 GPU slots. When the workload has no ceiling, neither should your machine.
          </p>

          <div className="hero-buttons">
            <button className="btn-main">CONFIGURE NOW</button>
            <button className="btn-outline">LEARN MORE</button>
          </div>

          <div className="hero-stats">
            <div className="stat-item">
              <div className="stat-num">8<span>TB</span></div>
              <div className="stat-label">Max Memory</div>
            </div>
            <div className="stat-item">
              <div className="stat-num">24</div>
              <div className="stat-label">Drive Bays</div>
            </div>
            <div className="stat-item">
              <div className="stat-num">2<span>×</span></div>
              <div className="stat-label">Xeon CPUs</div>
            </div>
            <div className="stat-item">
              <div className="stat-num">8</div>
              <div className="stat-label">PCIe 5.0 Slots</div>
            </div>
          </div>
        </div>

        {/* RIGHT MACHINE VISUAL */}
        <div className="hero-visual">
          <div className="machine-wrap">
            <div className="ring ring-1"></div>
            <div className="ring ring-2"></div>
            <div className="ring ring-3"></div>
            <div className="machine-bracket"></div>
            <div className="machine-scan"></div>

            {/* Data labels */}
            <div className="data-label dl-1">DUAL XEON SP</div>
            <div className="data-label dl-2">PCIe 5.0 ×16</div>
            <div className="data-label dl-3">TITAN PSU ×2</div>
            <div className="data-label dl-4 right">DDR5 ECC REG</div>
            <div className="data-label dl-5 right">NVME ×8</div>

            <TowerSvg />
          </div>
        </div>
      </div>

      <div className="scroll-hint">
        <span>Scroll</span>
        <div className="scroll-line"></div>
      </div>
    </section>
  );
};

export default Hero;
