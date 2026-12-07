import type { ComponentProps } from "react";
import type { ClerkProvider } from "@clerk/nextjs";

type ClerkAppearance = NonNullable<ComponentProps<typeof ClerkProvider>["appearance"]>;

/**
 * Khemify Daylight Brand Studio theme for Clerk v7 (Core 3) prebuilt components.
 * Aligned with DESIGN.md tokens:
 * - Ink: #1E0240 | Muted: #5B4A78 | Vellum: #F6F2FC | Rule: #E6DCF5
 * - Brand Violet Deep: #6A16D8 | Brand Violet: #8F38F6 | Gold: #F2B84B
 */
export const khemifyClerkAppearance: ClerkAppearance = {
  variables: {
    colorPrimary: "#6A16D8",
    colorPrimaryForeground: "#FFFFFF",
    colorBackground: "#FFFFFF",
    colorForeground: "#1E0240",
    colorMuted: "#F6F2FC",
    colorMutedForeground: "#5B4A78",
    colorInput: "#FFFFFF",
    colorInputForeground: "#1E0240",
    colorBorder: "#E6DCF5",
    colorNeutral: "#1E0240",
    colorRing: "rgba(143, 56, 246, 0.28)",
    colorModalBackdrop: "rgba(30, 2, 64, 0.44)",
    colorDanger: "#DC2626",
    colorSuccess: "#16A34A",
    colorWarning: "#D97706",
    borderRadius: "0.75rem",
    fontFamily: "var(--font-brand)",
    fontFamilyButtons: "var(--font-brand)",
    fontFamilyMono: "var(--font-telemetry)",
  },
  options: {
    logoImageUrl: "/brand/app-icon.png",
    logoPlacement: "inside",
    logoLinkUrl: "/",
    socialButtonsPlacement: "top",
    socialButtonsVariant: "blockButton",
    showOptionalFields: false,
  },
  elements: {
    cardBox: {
      boxShadow: "0 24px 56px rgba(30, 2, 64, 0.10)",
      border: "1px solid #E6DCF5",
      borderRadius: "20px",
    },
    card: {
      backgroundColor: "#FFFFFF",
      borderRadius: "20px",
    },
    headerTitle: {
      color: "#1E0240",
      fontWeight: 700,
      letterSpacing: "-0.02em",
    },
    headerSubtitle: {
      color: "#5B4A78",
    },
    socialButtonsBlockButton: {
      backgroundColor: "#FBF8FF",
      borderColor: "#D2C2EC",
      color: "#1E0240",
      fontWeight: 600,
      "&:hover": {
        backgroundColor: "#ECE3FA",
        borderColor: "#B69CE0",
      },
    },
    formFieldInput: {
      borderColor: "#D2C2EC",
      backgroundColor: "#FFFFFF",
      color: "#1E0240",
      "&:focus": {
        borderColor: "#6A16D8",
        boxShadow: "0 0 0 3px rgba(143, 56, 246, 0.18)",
      },
    },
    formButtonPrimary: {
      backgroundColor: "#6A16D8",
      color: "#FFFFFF",
      fontWeight: 600,
      boxShadow: "0 8px 20px rgba(106, 22, 216, 0.24)",
      "&:hover": {
        backgroundColor: "#8F38F6",
      },
      "&:active": {
        backgroundColor: "#5A11BA",
      },
    },
    footerActionLink: {
      color: "#6A16D8",
      fontWeight: 600,
      "&:hover": {
        color: "#8F38F6",
      },
    },
    userButtonPopoverCard: {
      border: "1px solid #E6DCF5",
      boxShadow: "0 20px 44px rgba(30, 2, 64, 0.12)",
      borderRadius: "16px",
    },
    userButtonAvatarBox: {
      width: "34px",
      height: "34px",
      border: "1.5px solid #D2C2EC",
    },
  },
};
