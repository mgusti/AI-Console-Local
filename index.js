
const { baseURL, keySource, providerLabel } = require("./server/config");
const { getClient, resolveModel } = require("./server/ai");

async function main() {
  try {
    const client = getClient();
    const model = await resolveModel(undefined, { preferProviderModels: true });

    console.log(`Provider : ${providerLabel} (${baseURL})`);
    console.log(`Key env  : ${keySource}`);
    console.log(`Model    : ${model}`);

    const response = await client.chat.completions.create({
      model,
      messages: [
        {
          role: "user",
          content: "Halo! Perkenalkan dirimu.",
        },
      ],
    });

    console.log("\nJawaban AI:");
    console.log(response.choices[0].message.content);
  } catch (error) {
    console.log("\nTerjadi kesalahan:");
    console.log("Status:", error.status || error.statusCode || "-");
    console.log("Pesan:", error.message);
    if (error.error) console.log("Detail:", error.error);
  }
}

main();
