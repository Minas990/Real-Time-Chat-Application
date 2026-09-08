run it with minikube or docker desktop 

for helm run helm template chatty .\k8s\helm\template -n chatty -f .\k8s\helm\values-dev.yaml | Set-Content -Encoding utf8 generated.yaml 

fill the values dont forget
ex: 
@'
aws:
  accountId: "abc"
redis:
  host: myapp-abc.amazon etcc
database:
  host: myapp-abc.amazon etcc
'@ | Set-Content -Encoding ascii .\k8s\helm\values-dev.yaml

