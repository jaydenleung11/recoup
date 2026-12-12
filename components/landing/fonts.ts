// Landing-page typefaces from the original template. Scoped to the landing page so the signed-in app keeps Geist.
import { Instrument_Sans, JetBrains_Mono } from "next/font/google";

export const instrumentSans = Instrument_Sans({ subsets: ["latin"], variable: "--font-instrument" });
export const jetbrainsMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });
