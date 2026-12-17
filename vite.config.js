import { defineConfig } from 'vite'
import { resolve } from 'node:path'

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        register: resolve(__dirname, 'register.html'),
        trees: resolve(__dirname, 'trees.html'),
        tree: resolve(__dirname, 'tree.html'),
        account: resolve(__dirname, 'account.html'),
        heritage: resolve(__dirname, 'heritage.html'),
        contribute: resolve(__dirname, 'contribute.html'),
        suggest: resolve(__dirname, 'suggest.html'),
        tombMap: resolve(__dirname, 'tomb-map.html'),
        journal: resolve(__dirname, 'journal.html'),
        personalJournal: resolve(__dirname, 'personal-journal.html'),
        claim: resolve(__dirname, 'claim.html'),
        plans: resolve(__dirname, 'plans.html'),
        admin: resolve(__dirname, 'admin.html'),
      },
    },
  },
})
