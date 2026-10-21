// Import Express to create our backend server and API routes.
import express from "express";

// Import CORS to allow requests from our frontend.
import cors from "cors";

// Import our application configuration, such as the port number.
import { config } from "./config/config.js";

// Import the PostgreSQL client used to communicate with our database.
import { sql } from "./db/index.js";

// Import the Redis client used to communicate with Redis.
import { redis } from "./config/redis.js";


// Create an Express application.
// We will use this app to define routes and handle HTTP requests.
const app = express();


// Configure CORS middleware.
// This allows our frontend running at localhost:5173 to call our backend.
app.use(
  cors({
    origin: "http://localhost:5173",
  }),
);


// Register middleware that automatically parses incoming JSON request bodies.
// After this, we can access the parsed data using req.body.
app.use(express.json());


// Create a GET endpoint for the root URL: "/".
// When someone visits the root URL, send a welcome message.
app.get("/", (_req, res) => {
  res.send("Welcome to the OrderPilot API!");
});


// Create a GET endpoint at "/api/health".
// This endpoint lets us check whether the API is responding.
app.get("/api/health", (_req, res) => {
  // Send HTTP status code 200, meaning the request was successful.
  // Return a JSON object containing basic information about the API.
  res.status(200).json({
    // Indicates that the health endpoint is responding.
    status: "healthy",

    // Name of our application.
    application: "OrderPilot API",

    // Get the current date and time in ISO format.
    timestamp: new Date().toISOString(),
  });
});


// Define an asynchronous function to close our external connections.
// We call this function when the application needs to shut down.
async function closeConnections() {
  // Try to close the PostgreSQL and Redis connections at the same time.
  // Promise.allSettled waits for both operations to finish,
  // even if one of them fails.
  await Promise.allSettled([
    sql.end(),    // Close the PostgreSQL connection pool.
    redis.quit(), // Gracefully close the Redis connection.
  ]);

  // Print a message to let us know the cleanup was attempted.
  console.log("Database and Redis connections closed");
}


// Define the function responsible for starting our application.
// It is async because connecting to databases takes time.
async function startServer() {
  // Use try/catch to handle errors that occur during startup.
  try {
    // -------------------------------
    // STEP 1: Check the PostgreSQL connection.
    // -------------------------------

    // Run a simple SQL query to verify that PostgreSQL is responding.
    // "await" waits until the query succeeds or throws an error.
    await sql`SELECT 1`;

    // Print a success message if the query works.
    console.log("PostgreSQL connected successfully");


    // -------------------------------
    // STEP 2: Connect to Redis.
    // -------------------------------

    // Establish a connection to the Redis server.
    await redis.connect();

    // Send a ping command to check that Redis responds.
    await redis.ping();

    // Print a success message if Redis responds correctly.
    console.log("Redis connected successfully");


    // -------------------------------
    // STEP 3: Start the Express HTTP server.
    // -------------------------------

    // Start listening for incoming HTTP requests on the configured port.
    // For example, config.port might be 3000.
    // The callback runs after the server starts listening successfully.
    const server = app.listen(config.port, () => {
      // Print the port number so we know where the server is running.
      console.log(`OrderPilot API running on port ${config.port}`);
    });


    // -------------------------------
    // STEP 4: Define the graceful shutdown function.
    // -------------------------------

    // This function runs when the application receives a shutdown signal.
    // "signal" tells us which signal triggered the shutdown.
    async function shutdown(signal: string) {
      // Log the signal that was received.
      console.log(`${signal} received. Shutting down...`);

      // Stop accepting new HTTP connections and wait for existing
      // connections to finish before running the callback.
      server.close(async (error) => {

        // Check whether the HTTP server encountered a shutdown error.
        if (error) {
          // Print the error so we can investigate what went wrong.
          console.error("HTTP server shutdown error:", error);

          // Set the process exit code to 1 to indicate failure.
          process.exitCode = 1;
        }

        // Close PostgreSQL and Redis after the HTTP server has closed.
        await closeConnections();

        // If there was no HTTP server shutdown error,
        // mark the process exit as successful.
        if (!error) {
          process.exitCode = 0;
        }
      });
    }


    // -------------------------------
    // STEP 5: Listen for shutdown signals.
    // -------------------------------

    // SIGINT is commonly received when we press Ctrl+C in the terminal.
    // Call shutdown() to stop the server and clean up connections.
    // "void" indicates that we are intentionally not awaiting its promise
    // inside this event listener.
    process.on("SIGINT", () => void shutdown("SIGINT"));

    // SIGTERM is commonly sent by a process manager or deployment
    // environment when it wants our application to stop.
    // Handle it using the same shutdown function.
    process.on("SIGTERM", () => void shutdown("SIGTERM"));

  } catch (error) {
    // -------------------------------
    // STEP 6: Handle startup errors.
    // -------------------------------

    // If PostgreSQL, Redis, or another startup operation fails,
    // execution jumps to this catch block.
    console.error("Application startup failed:", error);

    // Attempt to close database and Redis connections
    // so we do not leave resources open.
    await closeConnections();

    // Set the exit code to 1 to indicate that startup failed.
    process.exitCode = 1;
  }
}


// -------------------------------
// STEP 7: Start the application.
// -------------------------------

// Call startServer() to begin the startup process.
// Without this line, defining the function alone would not run it.
// "void" indicates that we are intentionally not awaiting the promise here.
void startServer(); 