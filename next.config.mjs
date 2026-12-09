/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [{ source:'/boards/:board([a-z0-9-]+)', destination:'/loop.html' }];
  },
};

export default nextConfig;
