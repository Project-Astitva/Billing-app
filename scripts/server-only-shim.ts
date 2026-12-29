// Scripts run outside Next.js, where `import "server-only"` would throw. tsconfig.scripts.json points
// that import here instead. (Running node with --conditions react-server would also silence it, but
// that loads React's server build, which the PDF renderer can't work with.)
export {};
