/** @type {import('next').NextConfig} */
const nextConfig = {}

module.exports =
  process.env.NODE_ENV === 'development'
    ? async (...args) =>
        (await import('vibegarden/next/config')).withVibegarden(nextConfig)(...args)
    : nextConfig
