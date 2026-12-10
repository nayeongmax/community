/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [
      { source:'/operator-login', destination:'/loop-operator-login.html' },
      { source:'/boards/:board([a-z0-9-]+)', destination:'/loop.html' },
      { source:'/write', destination:'/loop.html' },
      { source:'/write/:board([a-z0-9-]+)', destination:'/loop.html' },
    ];
  },
};

export default nextConfig;
