export class GitController {
  constructor(service) {
    this.service = service;
  }

  status = async (req, res) => {
    const connections = Array.isArray(req.body?.connections) ? req.body.connections : [];
    res.json(await this.service.status(connections));
  };

  proxy = async (req, res) => {
    try {
      res.json(await this.service.proxy(req.body));
    } catch (err) {
      res.status(err.status || 502).json({ ok: false, error: err.status ? err.message : 'Git provider request failed.' });
    }
  };
}
