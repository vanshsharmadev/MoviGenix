require("dotenv").config();
const app =  require("./src/app.js");
const connectToDB = require("./src/db/db.js");


connectToDB();

if (process.env.NODE_ENV !== "production" || !process.env.VERCEL) {
  app.listen(process.env.PORT || 3000, () => {
    console.log('Server listening');
  });
}

module.exports = app;