const hosted = process.env.NEXT_PUBLIC_ORBIT_HOSTED === "1";

export default hosted ? { output: "export", trailingSlash: true, devIndicators: false } : {
  devIndicators: false,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination:
          (process.env.API_ORIGIN || "http://127.0.0.1:8010") + "/api/:path*",
      },
    ];
  },
};
