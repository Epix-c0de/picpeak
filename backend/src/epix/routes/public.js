/**
 * Public platform version info — consumed by the super-admin dashboard's
 * update alert. No auth, no tenant data: only the running build version and
 * the latest published release for its channel.
 */

const express = require('express');
const logger = require('../../utils/logger');
const {
  checkForUpdates,
  getCurrentVersion,
  getCurrentChannel,
} = require('../../services/updateCheckService');

const router = express.Router();

router.get('/version', async (req, res) => {
  try {
    const current = await getCurrentVersion();
    const channel = getCurrentChannel(current);
    let latest = current;
    let updateAvailable = false;
    let releaseUrl = null;

    if (process.env.UPDATE_CHECK_ENABLED !== 'false') {
      const info = await checkForUpdates(req.query.refresh === 'true');
      latest = info.latest?.forChannel || current;
      updateAvailable = Boolean(info.updateAvailable);
      if (updateAvailable) {
        releaseUrl = `https://github.com/PicPeak/picpeak/releases/tag/v${latest}`;
      }
    }

    res.json({
      current,
      channel,
      latest,
      updateAvailable,
      releaseUrl,
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    logger.error('[epix] public version error:', error);
    res.status(500).json({ error: 'Failed to read version info' });
  }
});

module.exports = router;
