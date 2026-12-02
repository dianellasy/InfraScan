import infrascanLogo from "../assets/infrascan.svg";
import urbanRoad from "../assets/landing/urban-india.jpg";
import potholeRoad from "../assets/landing/marked-pothole.jpg";
import roadWork from "../assets/landing/road-work.jpg";
import mountainRoad from "../assets/landing/mountain-road.jpg";
import forestRoad from "../assets/landing/forest-road.jpg";
import roadCrew from "../assets/landing/road-crew.jpg";
import forestCurve from "../assets/landing/forest-curve.jpg";
import aerialRoadwork from "../assets/landing/aerial-roadwork.jpg";
import "./landing.css";
import "./editorial.css";

const contributors = [
  {
    name: "Huy Bui",
    initials: "HB",
    area: "Backend & geolocation",
    built: "Built the FastAPI and Celery pipeline, video ingestion, Cloudflare R2 storage integration, GPS-based geolocation, issue consolidation, and early map integration.",
    latest: "Latest visible work: authentication integration, dashcam video quality, and model testing.",
  },
  {
    name: "Atul Chahar",
    initials: "AC",
    area: "Machine learning & product integration",
    built: "Prepared and evaluated RDD2022 data, trained the road-damage models, documented model limits, and connected review and upload experiences. Other branches also show deployment and account-system work.",
    latest: "Latest visible work: improving upload guidance and handling video without embedded GPS.",
  },
  {
    name: "Gyan Ranjan Panda",
    initials: "GP",
    area: "Analytics & local runtime",
    built: "Built issue-centered analytics APIs and dashboard views, hotspot mapping, trends, CSV export, telemetry, and the local media and auth development path.",
    latest: "Latest visible work: interactive analytics filters, hotspot map, and urgent-issue views.",
  },
  {
    name: "Evan Jimenez",
    initials: "EJ",
    area: "Frontend foundation",
    built: "Started the React frontend, added project logo assets, updated frontend dependencies, and built an early upload-to-backend screen.",
    latest: "Latest visible work: frontend scaffolding and project setup.",
  },
  {
    name: "Dianella (dianellasy)",
    initials: "DS",
    area: "Platform & authentication",
    built: "Established the FastAPI API contract, local Docker stack, frontend CORS support, and Supabase authentication with application roles.",
    latest: "Latest visible work: authentication and role management.",
  },
  {
    name: "Esther (estherric)",
    initials: "ER",
    area: "Navigation & sign-in",
    built: "Created the prototype login and logout flow, frontend navigation, and a shared sidebar with account information on the deployment branch.",
    latest: "Latest visible work: shared workspace navigation.",
  },
  {
    name: "Eileen Nguyen (einguyen)",
    initials: "EN",
    area: "Detection review",
    built: "Added the detections register and detection review interface for examining model output and supporting the human review workflow.",
    latest: "Latest visible work: detection register and review UI.",
  },
  {
    name: "Adarsh",
    initials: "AD",
    area: "Pothole model",
    built: "Contributed pothole model work and shipped a v1 model milestone recorded in the repository history.",
    latest: "Latest visible work: v1 pothole model milestone.",
  },
] as const;

function PublicHeader({ active }: { active: "home" | "about" }) {
  return (
    <header className="public-header">
      <div className="public-container public-header-inner">
        <nav className="public-nav public-nav-left" aria-label="Explore InfraScan">
          <a href="#/" aria-current={active === "home" ? "page" : undefined}>The project</a>
          <a href="#/about" aria-current={active === "about" ? "page" : undefined}>Our people</a>
        </nav>
        <a className="public-brand" href="#/" aria-label="InfraScan home">
          <img src={infrascanLogo} alt="" />
          <span>InfraScan</span>
        </a>
        <nav className="public-nav" aria-label="Public navigation">
          <a href="#/about">About</a>
          <a className="public-nav-cta" href="#/upload"><span className="public-nav-cta-open">Open&nbsp;</span>workspace <span aria-hidden="true">↗</span></a>
        </nav>
      </div>
    </header>
  );
}

function PublicFooter() {
  return (
    <footer className="public-footer">
      <div className="public-container public-footer-main">
        <div>
          <a className="public-brand" href="#/"><img src={infrascanLogo} alt="" /><span>InfraScan</span></a>
          <p>Road conditions, made visible.</p>
        </div>
        <div className="public-footer-links">
          <a href="#/">Home</a>
          <a href="#/about">About</a>
          <a href="#/upload">Workspace</a>
          <a href="https://github.com/dianellasy/InfraScan" target="_blank" rel="noreferrer">GitHub ↗</a>
        </div>
      </div>
      <div className="public-container public-credits">
        <span>© 2026 InfraScan contributors</span>
        <span>Open imagery: <a href="https://commons.wikimedia.org/wiki/File:The_road_on_the_mountain_(Unsplash).jpg" target="_blank" rel="noreferrer">mountain road</a>, <a href="https://commons.wikimedia.org/wiki/File:Aerial_view_of_a_forest_road_(Unsplash).jpg" target="_blank" rel="noreferrer">forest road</a>, <a href="https://commons.wikimedia.org/wiki/File:The_Road_(Unsplash).jpg" target="_blank" rel="noreferrer">forest curve</a>, <a href="https://commons.wikimedia.org/wiki/File:Road_under_construction_(Unsplash).jpg" target="_blank" rel="noreferrer">aerial roadwork</a>, <a href="https://commons.wikimedia.org/wiki/File:Traffic_in_urban_India.jpg" target="_blank" rel="noreferrer">urban road</a>, <a href="https://commons.wikimedia.org/wiki/File:Road_construction_India.jpg" target="_blank" rel="noreferrer">roadwork</a>, <a href="https://commons.wikimedia.org/wiki/File:Marked_Pothole.jpg" target="_blank" rel="noreferrer">pothole by Crispin Cooper (CC BY-SA 4.0)</a>, <a href="https://commons.wikimedia.org/wiki/File:Road_Crew_Maintains_Asphalt.jpg" target="_blank" rel="noreferrer">road crew</a> · Wikimedia Commons</span>
      </div>
    </footer>
  );
}

export function LandingPage() {
  return (
    <div className="public-page editorial-page">
      <PublicHeader active="home" />
      <main>
        <section className="ed-hero">
          <div className="ed-hero-copy public-container">
            <p className="ed-overline">THE INFRASCAN PROJECT <span> / </span> ROAD INTELLIGENCE</p>
            <h1>Make every road issue <em>visible.</em></h1>
            <p>From the first road photo to a mapped, reviewable issue: clearer information for the communities and teams who depend on safer streets.</p>
            <div className="ed-hero-links"><a href="#/upload">Explore the workspace <span aria-hidden="true">↗</span></a><a href="#/about">Meet the team <span aria-hidden="true">↗</span></a></div>
          </div>
          <div className="ed-hero-scene">
            <img src={mountainRoad} alt="A winding road crossing green hills beneath distant mountains" />
            <div className="ed-scene-label"><span className="ed-scene-marker">⌖</span><span>01 / EVERY ROAD HAS A STORY</span></div>
            <svg className="ed-contours" viewBox="0 0 1400 400" preserveAspectRatio="none" aria-hidden="true"><path d="M-50 80C220 140 270 25 490 100S790 155 990 75s300-5 500 0"/><path d="M-50 105C220 165 270 50 490 125S790 180 990 100s300-5 500 0"/><path d="M-50 130C220 190 270 75 490 150S790 205 990 125s300-5 500 0"/><path d="M-50 155C220 215 270 100 490 175S790 230 990 150s300-5 500 0"/><path d="M-50 180C220 240 270 125 490 200S790 255 990 175s300-5 500 0"/></svg>
          </div>
          <div className="ed-field-notes public-container"><span>CAPTURE</span><span>DETECT</span><span>LOCATE</span><span>REVIEW</span><span>UNDERSTAND</span></div>
        </section>

        <section className="ed-intro public-container" id="problem">
          <div className="ed-section-lead"><span className="ed-overline">WHY INFRASCAN EXISTS</span><h2>Better road decisions begin with a clearer picture.</h2><p>Road damage is often reported in fragments. InfraScan connects what people see on the ground to an issue record that can be found, compared, and reviewed.</p></div>
          <div className="ed-story-grid">
            <article className="ed-story-card"><div className="ed-story-text"><span>01 / THE PROBLEM</span><h3>Damage should not disappear between reports.</h3><p>Scattered photos and repeated sightings make it hard to know where the same hazard keeps appearing.</p></div><img src={potholeRoad} alt="A marked pothole in asphalt awaiting repair" loading="lazy" /></article>
            <article className="ed-story-card"><div className="ed-story-text"><span>02 / OUR RESPONSE</span><h3>Put every observation on the map.</h3><p>Images, video, and location data become detections, evidence, and shared issues for review.</p></div><img src={urbanRoad} alt="Vehicles travelling along a tree lined city road in India" loading="lazy" /></article>
            <article className="ed-story-card"><div className="ed-story-text"><span>03 / THE GOAL</span><h3>Give road teams a better starting point.</h3><p>A visual record helps maintenance crews, engineers, and municipalities decide what deserves attention.</p></div><img src={roadCrew} alt="A road worker resurfacing asphalt" loading="lazy" /></article>
          </div>
        </section>

        <section className="ed-impact" id="impact">
          <svg viewBox="0 0 1200 500" preserveAspectRatio="none" aria-hidden="true"><path d="M-40 120C175 20 250 255 480 90s380-55 760-100"/><path d="M-40 150C175 50 250 285 480 120s380-55 760-100"/><path d="M-40 180C175 80 250 315 480 150s380-55 760-100"/><path d="M-40 210C175 110 250 345 480 180s380-55 760-100"/><path d="M-40 240C175 140 250 375 480 210s380-55 760-100"/></svg>
          <div className="public-container ed-impact-inner"><div><span className="ed-overline">THE IMPACT WE ARE WORKING TOWARD</span><h2>One shared view of the roads we share.</h2></div><div><p>Residents, commuters, and road teams see different parts of the same problem. InfraScan brings their observations together so a road issue can be located, inspected, and followed through review.</p><a className="ed-pill" href="#/upload">See the workspace <span aria-hidden="true">↗</span></a></div></div>
          <div className="public-container ed-impact-counts"><div><strong>04</strong><span>damage classes detected</span></div><div><strong>06</strong><span>countries in training data</span></div><div><strong>01</strong><span>connected issue record</span></div></div>
        </section>

        <section className="ed-photo-story" aria-label="Roads and the people who care for them">
          <div className="ed-photo-story-heading public-container"><span className="ed-overline">OUT IN THE WORLD</span><h2>Every road is part of a community.</h2></div>
          <div className="ed-photo-ribbon"><figure><img src={urbanRoad} alt="City traffic in India" loading="lazy" /><figcaption>Urban streets</figcaption></figure><figure><img src={roadWork} alt="Road construction in India" loading="lazy" /><figcaption>Road teams</figcaption></figure><figure><img src={forestCurve} alt="Curving road through autumn woodland" loading="lazy" /><figcaption>Long routes</figcaption></figure><figure><img src={roadCrew} alt="Asphalt maintenance worker" loading="lazy" /><figcaption>Hands-on repair</figcaption></figure><figure><img src={aerialRoadwork} alt="Aerial view of work on a traffic circle" loading="lazy" /><figcaption>Every landscape</figcaption></figure></div>
        </section>

        <section className="ed-work public-container" id="how-it-works"><div className="ed-work-intro"><span className="ed-overline">HOW IT WORKS</span><h2>From a sighting to a shared issue.</h2><p>InfraScan gives each step a clear purpose and keeps the original evidence close at hand.</p></div><div className="ed-work-grid"><div className="ed-work-photo"><img src={roadWork} alt="A road crew working near Sakleshpur, India" loading="lazy" /><span>FIELD NOTE / 001</span></div><div className="ed-work-list"><details open><summary><span>01</span> Capture a road photo or video</summary><p>Submit a JPEG or supported dashcam footage with location and capture information.</p></details><details><summary><span>02</span> Detect visible damage</summary><p>A YOLO-based model marks potholes, longitudinal cracks, transverse cracks, and alligator cracks.</p></details><details><summary><span>03</span> Link detections to places</summary><p>GPS and camera geometry support location estimates. Nearby repeat sightings can be grouped into one issue.</p></details><details><summary><span>04</span> Review the evidence</summary><p>Maps, review queues, and analytics give people a way to inspect findings and understand patterns.</p></details><a className="ed-pill ed-pill-dark" href="#/upload">Try the workspace ↗</a></div></div></section>

        <section className="ed-projects" id="technology"><div className="public-container"><div className="ed-projects-heading"><div><span className="ed-overline">THE SYSTEM WE HAVE BUILT</span><h2>Technology grounded in real road evidence.</h2></div><p>From computer vision to human review, the platform is built as one connected pipeline.</p></div><div className="ed-project-grid"><article><img src={potholeRoad} alt="Pothole in asphalt" loading="lazy" /><span>01 / VISION</span><h3>Road damage detection</h3><p>The current model identifies potholes and three crack types in road imagery.</p></article><article><img src={aerialRoadwork} alt="Aerial view of a road intersection under construction" loading="lazy" /><span>02 / LOCATION</span><h3>Geolocated observations</h3><p>Photo coordinates and dashcam GPS help position findings on the issue map.</p></article><article><img src={forestCurve} alt="Road curving through woodland" loading="lazy" /><span>03 / ISSUES</span><h3>Repeat-sighting matching</h3><p>Nearby detections of the same damage can connect to a shared issue.</p></article><article><img src={roadCrew} alt="Worker maintaining road pavement" loading="lazy" /><span>04 / PROCESSING</span><h3>FastAPI and Celery</h3><p>Submissions are accepted by the API and processed asynchronously by workers.</p></article><article><img src={forestRoad} alt="Aerial road through forest" loading="lazy" /><span>05 / OPERATIONS</span><h3>Maps and analytics</h3><p>React views bring hotspots, trends, and review queues into one workspace.</p></article><article><img src={roadWork} alt="Road building in India" loading="lazy" /><span>06 / EVIDENCE</span><h3>Records that can be reviewed</h3><p>PostgreSQL and media storage keep issues, detections, and annotated evidence together.</p></article></div><div className="ed-model-note"><strong>Research in progress</strong><p>The model remains an MVP. It can miss damage and performs unevenly across countries; human review and local validation remain essential.</p><a href="#/about">Read about the team ↗</a></div></div></section>

        <section className="ed-communities public-container"><span className="ed-overline">WHO IT CAN HELP</span><h2>Made for the people using, maintaining, and planning our roads.</h2><div className="ed-community-grid"><article><img src={urbanRoad} alt="Commuters on an urban road" loading="lazy" /><div><span>COMMUNITIES</span><h3>Residents & commuters</h3><p>Contribute local sightings and understand the conditions along daily routes.</p></div></article><article><img src={roadCrew} alt="Road crew maintaining asphalt" loading="lazy" /><div><span>FIELD TEAMS</span><h3>Maintenance crews</h3><p>Start from a mapped issue with supporting road evidence.</p></div></article><article><img src={roadWork} alt="Road construction team in India" loading="lazy" /><div><span>PUBLIC WORKS</span><h3>Engineers & municipalities</h3><p>Explore trends and repeated hotspots to help plan inspection and repair.</p></div></article></div><p className="ed-geography">The training imagery spans India, Japan, the United States, Norway, Czechia, and China. Local performance must be validated before operational use in any community.</p></section>

        <section className="ed-finish public-container"><div><span className="ed-overline">THE ROAD AHEAD</span><h2>See the road more clearly. Start here.</h2><p>Explore the project in the workspace, or meet the contributors behind it.</p></div><div><a href="#/upload">Open workspace ↗</a><a href="#/about">Meet the team ↗</a></div></section>
      </main>
      <PublicFooter />
    </div>
  );
}

export function AboutPage() {
  return (
    <div className="public-page editorial-page">
      <PublicHeader active="about" />
      <main>
        <section className="public-about-hero public-container">
          <p className="public-kicker"><span className="public-kicker-line" /> THE PEOPLE BEHIND INFRASCAN</p>
          <h1>Built by people who believe better roads start with better information.</h1>
          <p>InfraScan brings together machine learning, backend systems, mapping, product design, and review tools. Every contribution below is drawn from repository commits and project documentation.</p>
          <div className="public-about-summary"><span><strong>08</strong> contributors</span><span><strong>04</strong> detection classes</span><span><strong>01</strong> shared mission</span></div>
        </section>
        <section className="public-about-team public-container">
          <div className="public-about-heading"><div><p className="public-kicker">CONTRIBUTORS</p><h2>The work behind the work.</h2></div><p>“Latest visible work” reflects the last relevant commits we found. The repository does not establish each person’s live assignment.</p></div>
          <div className="public-people-grid">
            {contributors.map((person) => (
              <article className="public-person" key={person.name}>
                <div className="public-person-head"><span className="public-avatar" aria-hidden="true">{person.initials}</span><span className="public-person-area">{person.area}</span></div>
                <h3>{person.name}</h3>
                <p>{person.built}</p>
                <div className="public-person-latest">{person.latest}</div>
              </article>
            ))}
          </div>
        </section>
        <section className="public-about-method public-container">
          <div><p className="public-kicker">OUR APPROACH</p><h2>Make the evidence useful. Keep the limits visible.</h2></div>
          <div><p>InfraScan connects a detected mark to a place, a record, and a review decision. That turns individual observations into a clearer picture of road conditions for communities and the teams that serve them.</p><p>The model card documents important limitations, including missed potholes and uneven performance across countries. Human review remains part of the workflow as the technology improves.</p><a href="https://github.com/dianellasy/InfraScan" target="_blank" rel="noreferrer">Explore the repository <span aria-hidden="true">↗</span></a></div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
