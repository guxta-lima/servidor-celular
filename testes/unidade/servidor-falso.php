<?php
// Servidor de mentira para os testes (php -S): imita a API do Cloudflare e um site com redirecionamentos.
// O estado fica em $ESTADO (JSON), que o teste lê no fim.
$ESTADO = getenv('FALSO_ESTADO') ?: sys_get_temp_dir() . '/falso-estado.json';
$est = is_file($ESTADO) ? json_decode(file_get_contents($ESTADO), true) : null;
$est ??= ['zonas' => ['exemplo.com.br' => 'zona1'], 'dns' => [], 'ingress' => [['service' => 'http_status:404']], 'puts' => 0];
$salvar = function () use (&$est, $ESTADO) { file_put_contents($ESTADO, json_encode($est)); };   // por referência: uma função de seta copiaria o estado inicial
$uri = parse_url($_SERVER['REQUEST_URI']); $p = $uri['path']; parse_str($uri['query'] ?? '', $q); $m = $_SERVER['REQUEST_METHOD'];
$corpo = json_decode(file_get_contents('php://input'), true) ?: [];
$j = function ($r, int $st = 200) { http_response_code($st); header('Content-Type: application/json'); echo json_encode(['success' => $st < 300, 'result' => $r, 'errors' => $st < 300 ? [] : [['code' => 9109, 'message' => 'sem permissão']]]); exit; };
if (($_SERVER['HTTP_AUTHORIZATION'] ?? '') !== 'Bearer chave-boa' && str_starts_with($p, '/client')) $j(null, 403);

// ---- site de mentira (o que o nginx de um site devolveria)
if ($p === '/ok') $j('pagina');
if ($p === '/' || $p === '/app/') { echo 'ok'; exit; }
if ($p === '/raiz') { header('Location: /login.html', true, 302); exit; }                    // app feito para a raiz: foge do prefixo
if ($p === '/app/raiz') { header('Location: /login.html', true, 302); exit; }
if ($p === '/app/dentro') { header('Location: /app/entrar', true, 302); exit; }
if ($p === '/app/entrar') { echo 'login'; exit; }
if ($p === '/outro-host') { header('Location: http://127.0.0.1/login', true, 302); exit; }    // Spring sem forward-headers
if ($p === '/externo') { header('Location: https://www.exemplo.org/x', true, 302); exit; }
if ($p === '/loop') { header('Location: /loop', true, 302); exit; }
if ($p === '/sem') { http_response_code(404); echo 'nginx 404'; exit; }
if ($p === '/quebrado') { http_response_code(500); exit; }
if ($p === '/pede-login') { header('Location: /login2', true, 302); exit; }
if ($p === '/login2') { http_response_code(401); exit; }

// ---- API do Cloudflare
if (preg_match('#^/client/v4/zones$#', $p)) { $n = $q['name'] ?? ''; $z = $est['zonas'][$n] ?? null; $j($z ? [['id' => $z, 'name' => $n]] : []); }
if (preg_match('#^/client/v4/zones/([^/]+)/dns_records(?:/([^/]+))?$#', $p, $mm)) {
    if ($m === 'GET') $j(array_values(array_filter($est['dns'], fn($r) => $r['name'] === ($q['name'] ?? ''))));
    if ($m === 'POST') { $r = $corpo + ['id' => 'dns' . (count($est['dns']) + 1)]; $est['dns'][] = $r; $salvar(); $j($r); }
    if ($m === 'DELETE') { $est['dns'] = array_values(array_filter($est['dns'], fn($r) => $r['id'] !== ($mm[2] ?? ''))); $salvar(); $j(['id' => $mm[2]]); }
}
if (preg_match('#^/client/v4/accounts/([^/]+)/cfd_tunnel/([^/]+)/configurations$#', $p)) {
    if ($m === 'GET') $j(['config' => ['ingress' => $est['ingress'], 'warp-routing' => new stdClass()]]);
    if ($m === 'PUT') { $est['ingress'] = $corpo['config']['ingress']; $est['puts']++; $est['ultimo_put'] = $corpo; $salvar(); $j(['config' => $corpo['config']]); }
}
http_response_code(404); echo 'rota desconhecida: ' . $p;
