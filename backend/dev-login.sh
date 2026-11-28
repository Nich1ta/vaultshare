# Logs in the two test users and saves their tokens in this terminal.
# Usage: source dev-login.sh
login() {
  curl -s -X POST http://localhost:5678/api/auth/login \
    -H "Content-Type: application/json" \
    -d "{\"email\":\"$1\",\"loginKey\":\"$2\"}" |
    node -e "process.stdin.on('data',d=>console.log(JSON.parse(d).token))"
}
export TOKEN=$(login nichita@example.com test-key)
export TOKEN2=$(login attacker@example.com atk)
echo "TOKEN:  ${TOKEN:0:20}..."
echo "TOKEN2: ${TOKEN2:0:20}..."