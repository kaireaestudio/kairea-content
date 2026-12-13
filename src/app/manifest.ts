import type { MetadataRoute } from "next";

// Permite instalar la web en el móvil como una app ("Añadir a pantalla de inicio").
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kairea · Calendario de contenidos",
    short_name: "Kairea",
    description: "Revisa y aprueba tu calendario de publicaciones con Kairea Estudio.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0d0d0e",
    theme_color: "#0d0d0e",
    lang: "es",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
