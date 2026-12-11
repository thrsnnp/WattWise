import React from 'react';
import {
  Zap, ArrowRight, ArrowUpRight, ScanLine,
  Wallet, Plug, ChartNoAxesCombined, SlidersHorizontal,
  ShieldCheck, CheckCircle2, Activity, Building2
} from 'lucide-react';

const features = [
  {
    title: 'AI rate forecasting',
    description: 'Explore historical electricity rates and experimental machine learning predictions.',
    icon: ChartNoAxesCombined,
    page: 'Forecast'
  },
  {
    title: 'Smart bill scanner',
    description: 'Extract electricity bill details using OCR and confirm them before saving.',
    icon: ScanLine,
    page: 'Scan bill'
  },
  {
    title: 'Budget optimization',
    description: 'Create a realistic electricity budget while protecting essential appliances.',
    icon: Wallet,
    page: 'Budget'
  },
  {
    title: 'Appliance management',
    description: 'Understand how your appliances contribute to household electricity consumption.',
    icon: Plug,
    page: 'Appliances'
  },
  {
    title: 'Energy simulator',
    description: 'Explore how changes in consumption and electricity rates affect your estimated bill.',
    icon: SlidersHorizontal,
    page: 'Simulator'
  }
];

// Mirrors ml/data/providers.json (kept static so the landing page works offline).
const providerGroups = [
  ['Cebu', 'Central Visayas', [
    ['VECO', 'Visayan Electric'],
    ['MECO', 'Mactan Electric Company'],
    ['CEBECO I', 'Cebu I Electric Cooperative'],
    ['CEBECO II', 'Cebu II Electric Cooperative'],
    ['CEBECO III', 'Cebu III Electric Cooperative'],
    ['BANELCO', 'Bantayan Island Electric Cooperative'],
    ['CELCO', 'Camotes Electric Cooperative']
  ]],
  ['Bohol', 'Central Visayas', [
    ['BOHECO I', 'Bohol I Electric Cooperative'],
    ['BOHECO II', 'Bohol II Electric Cooperative'],
    ['BLCI', 'Bohol Light Company']
  ]],
  ['Siquijor', 'Negros Island Region', [
    ['PROSIELCO', 'Province of Siquijor Electric Cooperative']
  ]]
];
const providers = providerGroups.flatMap(([, , list]) => list);

export default function LandingPage({go, session}) {
  return (
    <div className="ww-landing">

      <section className="ww-hero">
        <div className="ww-hero-inner">

          <div className="ww-hero-copy">
            <div className="ww-kicker">
              <Zap size={15} fill="currentColor"/>
              SMARTER ENERGY FOR CENTRAL VISAYAS
            </div>

            <h1>
              Your energy.<br/>
              Your budget.<br/>
              <em>Your control.</em>
            </h1>

            <p>
              Make smarter electricity decisions with
              AI-powered rate forecasting, bill recognition
              and personalized energy planning.
            </p>

            <div className="ww-actions">
              <button className="yellow"
                onClick={() => go('Overview')}>
                {session ? 'Open my dashboard' : 'Get started'}
                <ArrowRight size={18}/>
              </button>

              <button className="ww-outline"
                onClick={() => go('Forecast')}>
                Explore electricity rates
              </button>
            </div>

            <div className="ww-trust">
              <span><CheckCircle2 size={16}/> Free academic prototype</span>
              <span><ShieldCheck size={16}/> User-controlled records</span>
            </div>
          </div>

          <div className="ww-hero-visual">
            <div className="ww-orbit ww-orbit-one"/>
            <div className="ww-orbit ww-orbit-two"/>

            <div className="ww-preview">
              <div className="ww-preview-top">
                <div className="ww-preview-brand">
                  <Zap size={20} fill="#FFD84D"/>
                  WattWise
                </div>
                <span>Illustrative preview</span>
              </div>

              <div className="ww-preview-body">
                <small>YOUR ENERGY OVERVIEW</small>
                <h3>Understand your usage.</h3>

                <div className="ww-preview-metrics">
                  <div>
                    <Wallet size={19}/>
                    <span>Monthly budget</span>
                    <strong>PHP 850</strong>
                  </div>
                  <div>
                    <Zap size={19}/>
                    <span>Consumption</span>
                    <strong>57 kWh</strong>
                  </div>
                </div>

                <div className="ww-preview-chart">
                  <div className="ww-chart-title">
                    <strong>Energy insights</strong>
                    <Activity size={19}/>
                  </div>

                  <div className="ww-bars" aria-hidden="true">
                    {[48,72,56,85,63,93,70,81,59,74,51,67].map((h,i) =>
                      <div key={i}
                        style={{
                          height: h+'%',
                          background: i===11 ? '#FFD84D' : '#246BFD',
                          opacity: i===11 ? 1 : .45+i*.04
                        }}/>
                    )}
                  </div>
                  <div className="ww-chart-labels">
                    <span>Jan</span><span>Apr</span>
                    <span>Jul</span><span>Dec</span>
                  </div>
                </div>

                <div className="ww-preview-bottom">
                  <CheckCircle2 size={18}/>
                  Plan ahead. Make informed decisions.
                </div>
              </div>
            </div>

            <div className="ww-floating ww-floating-top">
              <div className="ww-icon"><ScanLine size={23}/></div>
              <div>
                <small>SMART SCANNER</small>
                <strong>Scan your bill</strong>
              </div>
            </div>

            <div className="ww-floating ww-floating-bottom">
              <div className="ww-icon ww-icon-yellow">
                <ChartNoAxesCombined size={23}/>
              </div>
              <div>
                <small>MACHINE LEARNING</small>
                <strong>Rate forecasting</strong>
              </div>
            </div>
          </div>

        </div>
      </section>

      <section className="ww-provider-strip">
        <span>SELECT YOUR ELECTRICITY PROVIDER</span>
        <div>
          {providers.map(([short]) =>
            <strong key={short}>{short}</strong>
          )}
        </div>
      </section>

      <section className="ww-section">
        <div className="ww-section-heading">
          <small>YOUR ENERGY TOOLKIT</small>
          <h2>Make every kilowatt count.</h2>
          <p>
            Everything you need to understand, plan
            and manage household electricity costs.
          </p>
        </div>

        <div className="ww-feature-grid">
          {features.map(({title,description,icon:Icon,page}) =>
            <button key={page} className="ww-feature"
              onClick={() => go(page)}>
              <div className="ww-icon"><Icon size={25}/></div>
              <h3>{title}</h3>
              <p>{description}</p>
              <span>Explore feature <ArrowUpRight size={17}/></span>
            </button>
          )}
        </div>
      </section>

      <section className="ww-how">
        <div className="ww-section">
          <div className="ww-section-heading">
            <small>HOW IT WORKS</small>
            <h2>From electricity bills to better decisions.</h2>
          </div>

          <div className="ww-steps">
            {[
              ['01', ScanLine, 'Scan your bill',
                'Upload your electricity bill and verify the extracted information.'],
              ['02', ChartNoAxesCombined, 'Understand your energy',
                'Review your consumption, effective electricity rate and appliance estimates.'],
              ['03', Wallet, 'Optimize your budget',
                'Set a monthly target and explore practical reductions for flexible appliances.']
            ].map(([n,Icon,title,description]) =>
              <article key={n} className="ww-step">
                <div className="ww-step-top">
                  <Icon size={30}/>
                  <span>{n}</span>
                </div>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            )}
          </div>
        </div>
      </section>

      <section className="ww-section ww-provider-section">
        <div className="ww-section-heading">
          <small>BUILT FOR CEBU, BOHOL AND SIQUIJOR HOUSEHOLDS</small>
          <h2>Local electricity. Personal insights.</h2>
          <p>
            Choose your provider to organize your
            residential electricity records.
          </p>
        </div>

        {providerGroups.map(([province, region, list]) =>
          <div className="ww-provider-group" key={province}>
            <h3>{province} <span>{region}</span></h3>
            <div className="ww-provider-grid">
              {list.map(([short,name]) =>
                <article key={short}>
                  <Building2 size={24}/>
                  <h3>{short}</h3>
                  <p>{name}</p>
                </article>
              )}
            </div>
          </div>
        )}

        <div className="ww-disclosure">
          <ShieldCheck size={23}/>
          <p>
            Rates and experimental forecasts are available for all
            {' '}{providers.length} utilities, each from its own published
            rate history. Source verification is pending, some months
            are missing for some providers, and forecasts are not
            official rates. Siquijor is listed under the Negros Island
            Region (RA 12000). OCR results require user confirmation.
          </p>
        </div>
      </section>

      <section className="ww-final">
        <small>START YOUR ENERGY JOURNEY</small>
        <h2>Better decisions begin with understanding.</h2>
        <p>Take the first step toward smarter electricity planning.</p>
        <button className="yellow"
          onClick={() => go('Overview')}>
          {session ? 'Open dashboard' : 'Get started with WattWise'}
          <ArrowRight size={18}/>
        </button>
      </section>

    </div>
  );
}