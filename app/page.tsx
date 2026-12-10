import { Navigation } from "@/components/organisms/navigation";
import { HeroSection } from "@/components/organisms/hero-section";
import { AboutSection } from "@/components/organisms/about-section";
import { ProjectsGrid } from "@/components/organisms/projects-grid";
import { ContactSection } from "@/components/organisms/contact-section";
import { Footer } from "@/components/organisms/footer";
import { loadProjects, loadSection } from "@/lib/content";

export default async function Home() {
  const [hero, about, projectsSection, contact, projects] = await Promise.all([
    loadSection("hero"),
    loadSection("about"),
    loadSection("projects"),
    loadSection("contact"),
    loadProjects(),
  ]);

  return (
    <main className="bg-background text-foreground">
      <Navigation />
      <HeroSection hero={hero} photo={about.photo} />
      <AboutSection about={about} />
      <ProjectsGrid section={projectsSection} projects={projects} />
      <ContactSection contact={contact} />
      <Footer />
    </main>
  );
}
