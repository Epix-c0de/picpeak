const express = require('express');

const router = express.Router();

router.get('/session', (req, res) => {
  res.json({ user: req.epixUser });
});

module.exports = router;
