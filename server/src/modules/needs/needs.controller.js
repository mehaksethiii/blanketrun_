'use strict';
const service = require('./needs.service');
const { ok, created } = require('../../shared/utils/response');

async function create(req, res) {
  created(res, await service.create(req.body, req.user));
}

async function update(req, res) {
  ok(res, await service.update(req.params.id, req.body, req.user));
}

async function list(req, res) {
  const { items, meta } = await service.list(req.query, req.user);
  ok(res, items, meta);
}

async function parse(req, res) {
  ok(res, await service.parseNeedMessage(req.body.text));
}

module.exports = { create, update, list, parse };
