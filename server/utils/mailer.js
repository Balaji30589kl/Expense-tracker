const fs = require("fs");
const path = require("path");
const nodemailer = require("nodemailer");
const config = require("../config/config");

// Sends email through SMTP when configured. Without SMTP (local development):
//  - the message is logged to the console, so you can click the link;
//  - if DEV_MAIL_FILE is set (never in production), the latest message is also
//    written to that file as JSON, which the end-to-end tests read.
// In tests (NODE_ENV=test) messages are collected in `outbox` instead.
const outbox = [];
let transport = null;

function getTransport() {
  if (!transport && config.smtp) transport = nodemailer.createTransport(config.smtp);
  return transport;
}

async function sendMail({ to, subject, text, html }) {
  const message = { from: config.mailFrom, to, subject, text, html };

  if (config.isTest) {
    outbox.push(message);
    return;
  }
  const smtp = getTransport();
  if (smtp) {
    await smtp.sendMail(message);
    return;
  }
  console.log(`\n[dev mailer] To: ${to}\n[dev mailer] Subject: ${subject}\n${text}\n`);
  if (config.devMailFile) {
    fs.mkdirSync(path.dirname(config.devMailFile), { recursive: true });
    fs.writeFileSync(config.devMailFile, JSON.stringify(message));
  }
}

module.exports = { sendMail, outbox };
