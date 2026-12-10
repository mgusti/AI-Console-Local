
require("dotenv").config();

const OpenAI = require("openai");

const client = new OpenAI({
    apiKey: process.env.ARTBLOOM_API_KEY,
    baseURL: "https://api.artbloom.tech/v1",
});

async function main() {
    try {
        const models = await client.models.list();

        console.log("Daftar model yang tersedia:");

        for (const model of models.data) {
            console.log("-", model.id);
        }

    } catch (error) {
        console.log("Status:", error.status);
        console.log("Error:", error.message);
    }
}

main();
