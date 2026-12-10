"use client";
import { motion } from "motion/react";
import { H2 } from "@/components/atoms/heading";
import { Markdown } from "@/components/atoms/markdown";
import type { Section } from "@/lib/content";

interface AboutSectionProps {
  about: Section<"about">;
}

export function AboutSection({ about }: AboutSectionProps) {
  return (
    <section
      id="about"
      className="py-32 px-6 bg-background/50 min-h-screen flex items-center nebula-bg"
    >
      <div className="max-w-4xl mx-auto flex flex-col items-center text-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-100px" }}
          transition={{ duration: 0.8, ease: [0.25, 1, 0.5, 1] }}
          className="flex flex-col items-center gap-4 mb-12"
        >
          <div className="flex items-center gap-2">
            <span className="text-secondary-text tracking-widest text-xs uppercase font-mono font-bold">
              Biography
            </span>
            <div className="w-12 h-px bg-secondary/40" />
          </div>
          <H2 className="text-5xl md:text-7xl tracking-tighter font-black">
            {about.heading}
          </H2>
        </motion.div>

        <div className="space-y-10 max-w-3xl">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ duration: 0.8, ease: [0.25, 1, 0.5, 1], delay: 0.15 }}
          >
            {/* The first paragraph is the intro, the rest is the description. */}
            <Markdown
              html={about.body}
              className="space-y-10 tracking-tight [&>p]:text-lg [&>p]:leading-relaxed [&>p]:text-foreground/60 [&>p:first-child]:font-medium [&>p:first-child]:text-foreground/90 md:[&>p:first-child]:text-2xl"
            />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ duration: 0.8, ease: [0.25, 1, 0.5, 1], delay: 0.45 }}
            className="flex flex-col items-center pt-10"
          >
            <h3 className="text-sm font-mono uppercase tracking-[0.3em] text-secondary-text font-bold mb-10">
              Technical Stack
            </h3>
            <div className="flex flex-wrap justify-center gap-6 items-center opacity-80 hover:opacity-100 transition-opacity duration-500">
              {about.skills.map((skill, index) => (
                <motion.div
                  key={skill}
                  initial={{ opacity: 0, scale: 0.8 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true, margin: "-100px" }}
                  transition={{
                    type: "spring",
                    stiffness: 100,
                    damping: 18,
                    delay: 0.5 + index * 0.04,
                  }}
                  className="relative group"
                >
                  <span className="relative inline-flex items-center h-8 md:h-10 px-4 rounded-md bg-white/5 border border-white/10 font-mono text-xs md:text-sm font-bold uppercase tracking-widest text-foreground/90 transition-all duration-500 hover:scale-125 hover:-translate-y-2">
                    {skill}
                  </span>
                  <div className="absolute -inset-2 bg-primary/20 rounded-lg blur-xl opacity-0 group-hover:opacity-100 transition-opacity" />
                </motion.div>
              ))}
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
