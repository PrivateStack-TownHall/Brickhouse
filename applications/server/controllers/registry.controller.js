export class RegistryController {
  constructor(service) {
    this.service = service;
  }

  health = async (req, res) => {
    await this.service.health();
    res.json({ ok: true });
  };

  read = async (req, res) => {
    res.json({ ok: true, ...await this.service.read() });
  };

  save = async (req, res) => {
    const { dataset, revision } = req.body || {};
    const saved = await this.service.save(dataset, revision);
    if (!saved) {
      return res.status(409).json({ ok: false, error: 'Registry changed. Export your edits and reload before saving again.' });
    }
    res.json({ ok: true, revision: saved });
  };
}
