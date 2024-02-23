import { execSync } from 'child_process'
import path from 'path'
import dotenv from 'dotenv'

// Load environment variables from .env file
dotenv.config()

const sqlFiles = [
  '../src/pipelines/migrations/20240215221224_init.sql',
]

const host = process.env.SUBGRAPH_HOST
const database = process.env.SUBGRAPH_DATABASE
const user = process.env.SUBGRAPH_USER

sqlFiles.forEach(file => {
  const filePath = path.resolve(__dirname, file)
  const command = `psql -h ${host} -d ${database} -U ${user} -f ${filePath}`
  
  try {
    console.log(`Executing file: ${filePath}`)
    // Here, the environment including PGPASSWORD is automatically available
    const output = execSync(command, { stdio: 'inherit', env: process.env }).toString()
    console.log(output)
  } catch (error) {
    console.error(`Error executing file ${filePath}:`, error)
    process.exit(1)
  }
})
