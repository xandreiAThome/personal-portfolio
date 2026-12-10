import { Navigation } from "@/components/organisms/navigation";
import { HeroAboutStretch } from "@/components/organisms/hero-about-stretch";
import { ProjectsStretch } from "@/components/organisms/projects-stretch";
import { AstrophotosSection } from "@/components/organisms/astrophotos-section";
import { ContactSection } from "@/components/organisms/contact-section";
import { Footer } from "@/components/organisms/footer";
import { JourneyProvider } from "@/components/organisms/journey-provider";
import { SceneBackdrop } from "@/components/organisms/scene-backdrop";
import { WaypointRail } from "@/components/molecules/waypoint-rail";
import { DistanceReadout } from "@/components/molecules/distance-readout";
import { AccessibleModeToggle } from "@/components/molecules/accessible-mode-toggle";
import { loadAstrophotos, loadProjects, loadSection } from "@/lib/content";
import { deepSkyReadout, lightYearRange } from "@/lib/sky/readout";

export default async function Home() {
  const [hero, about, projectsSection, astrophotosSection, contact, projects, astrophotos] =
    await Promise.all([
      loadSection("hero"),
      loadSection("about"),
      loadSection("projects"),
      loadSection("astrophotos"),
      loadSection("contact"),
      loadProjects(),
      // Drafts only in `next dev`.
      loadAstrophotos(),
    ]);
  // With no Astrophotos, the Section is left out. Its Waypoint, side-rail entry
  // and readout go with it, because the Journey visits only the Sections on the page.
  const showAstrophotos = astrophotos.length > 0;

  return (
    <JourneyProvider
      projectStars={projects.map(({ star }) => ({ name: star.name, distance: star.distance }))}
      astrophotoCount={astrophotos.length}
    >
      <SceneBackdrop
        heroHeadingParts={hero.headingParts}
        aboutHeading={about.heading}
        projectStars={projects.map(({ slug, title, star }) => ({ slug, title, star }))}
        skills={about.skills}
        deepSkyTargets={astrophotos.map(({ slug, target }) => ({
          slug,
          label: target.label,
          ra: target.ra,
          dec: target.dec,
          distance: target.distance?.lightYears,
        }))}
      />
      <main className="relative text-foreground pointer-events-none">
        <Navigation showAstrophotos={showAstrophotos} />
        <HeroAboutStretch hero={hero} about={about} />
        <ProjectsStretch section={projectsSection} projects={projects} />
        <div className="relative z-[25] pointer-events-auto">
          {showAstrophotos && (
            <AstrophotosSection section={astrophotosSection} astrophotos={astrophotos} />
          )}
          <ContactSection contact={contact} />
          <Footer />
        </div>
      </main>
      <AccessibleModeToggle />
      <WaypointRail projectTitles={projects.map(({ title }) => title)} />
      <DistanceReadout
        readouts={{ projects: lightYearRange(projects.map(({ star }) => star.distance)) }}
        astrophotoReadouts={astrophotos.map(({ target }) => deepSkyReadout(target))}
      />
    </JourneyProvider>
  );
}
