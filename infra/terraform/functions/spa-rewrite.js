function handler(event) {
  var request = event.request;
  var uri = request.uri || '/';

  // Rewrite root and trailing-slash directory routes to the SPA shell.
  if (uri.endsWith('/')) {
    request.uri = '/index.html';
    return request;
  }

  // Leave paths whose final segment has a file extension untouched so missing
  // static assets (e.g. /assets/nope.js, /nope.js) return a genuine 404 from S3.
  var lastSlash = uri.lastIndexOf('/');
  var lastSegment = lastSlash >= 0 ? uri.slice(lastSlash + 1) : uri;
  if (!lastSegment.includes('.')) {
    request.uri = '/index.html';
  }

  return request;
}
