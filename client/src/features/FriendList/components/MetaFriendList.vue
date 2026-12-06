<script setup>
// The Hub Friends list. FriendList serves both lists, but the Hub route needs
// its own component: the router view is unkeyed and keep-alive caches by
// component, so with one component type the village and Hub lists would share
// a single instance — moving between them would reuse the other list's rows
// and page. A distinct type gives each its own instance and its own cache.
import FriendList from './FriendList.vue'

defineOptions({ name: 'MetaFriendList' })
</script>

<template>
  <FriendList />
</template>
