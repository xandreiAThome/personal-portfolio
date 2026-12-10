import { Navigation } from "@/components/organisms/navigation";
import { HeroSection } from "@/components/organisms/hero-section";
import { AboutSection } from "@/components/organisms/about-section";
import { ProjectsGrid } from "@/components/organisms/projects-grid";
import { AstrophotosSection } from "@/components/organisms/astrophotos-section";
import { ContactSection } from "@/components/organisms/contact-section";
import { Footer } from "@/components/organisms/footer";
import { JourneyProvider } from "@/components/organisms/journey-provider";
import { SceneBackdrop } from "@/components/organisms/scene-backdrop";
import { WaypointRail } from "@/components/molecules/waypoint-rail";
import { DistanceReadout } from "@/components/molecules/distance-readout";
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
    <JourneyProvider>
      <SceneBackdrop
        projectStars={projects.map(({ slug, star }) => ({ slug, star }))}
        skills={about.skills}
        deepSkyTargets={astrophotos.map(({ slug, target }) => ({
          slug,
          label: target.label,
          ra: target.ra,
          dec: target.dec,
          distance: target.distance?.lightYears,
        }))}
      />
      <main className="relative z-10 text-foreground">
        <Navigation showAstrophotos={showAstrophotos} />
        <HeroSection hero={hero} />
        <AboutSection about={about} />
        <ProjectsGrid section={projectsSection} projects={projects} />
        {showAstrophotos && (
          <AstrophotosSection section={astrophotosSection} astrophotos={astrophotos} />
        )}
        <ContactSection contact={contact} />
        <Footer />
      </main>
      <WaypointRail />
      <DistanceReadout
        readouts={{ projects: lightYearRange(projects.map(({ star }) => star.distance)) }}
        astrophotoReadouts={astrophotos.map(({ target }) =>
          deepSkyReadout(target.label, target.distance?.lightYears),
        )}
      />
    </JourneyProvider>
  );
}
