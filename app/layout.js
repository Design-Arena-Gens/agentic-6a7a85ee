import "./globals.css";

export const metadata = {
  title: "AI Image-to-Video Agent",
  description: "Upload images and a prompt to generate a video in your browser.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <div className="container">{children}</div>
      </body>
    </html>
  );
}
